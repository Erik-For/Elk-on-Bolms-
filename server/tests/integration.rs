use std::time::Duration;

use elk_server::relay::Config;
use elk_server::voice::VOICE_MAGIC;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::oneshot;
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::tungstenite::Message as TMsg;
use tokio_tungstenite::{connect_async, MaybeTlsStream, WebSocketStream};

type WsClient = WebSocketStream<MaybeTlsStream<TcpStream>>;

async fn start_relay(config: Config) -> (u16, oneshot::Sender<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let (stop_tx, stop_rx) = oneshot::channel::<()>();
    tokio::spawn(async move {
        let _ = elk_server::serve(listener, config, async move {
            let _ = stop_rx.await;
        })
        .await;
    });
    (port, stop_tx)
}

async fn connect_ws(
    port: u16,
    path: &str,
    origin: &str,
) -> Result<WsClient, tokio_tungstenite::tungstenite::Error> {
    let url = format!("ws://127.0.0.1:{port}{path}");
    let mut req = url.into_client_request().unwrap();
    req.headers_mut()
        .insert("Origin", HeaderValue::from_str(origin).unwrap());
    let (ws, _) = connect_async(req).await?;
    Ok(ws)
}

async fn send_json(ws: &mut WsClient, val: Value) {
    ws.send(TMsg::Text(val.to_string().into())).await.unwrap();
}

async fn wait_json_matching<F>(ws: &mut WsClient, label: &str, mut pred: F) -> Value
where
    F: FnMut(&Value) -> bool,
{
    timeout(Duration::from_secs(3), async {
        loop {
            match ws.next().await {
                Some(Ok(TMsg::Text(txt))) => {
                    let v: Value = serde_json::from_str(txt.as_str()).unwrap();
                    if pred(&v) {
                        return v;
                    }
                }
                Some(Ok(TMsg::Ping(_))) | Some(Ok(TMsg::Pong(_))) | Some(Ok(TMsg::Binary(_))) => {}
                other => panic!("unexpected ws item while waiting for {label}: {other:?}"),
            }
        }
    })
    .await
    .unwrap_or_else(|_| panic!("timeout waiting for {label}"))
}

async fn wait_json(ws: &mut WsClient, expected_t: &str) -> Value {
    wait_json_matching(ws, expected_t, |v| {
        v.get("t").and_then(Value::as_str) == Some(expected_t)
    })
    .await
}

async fn wait_binary(ws: &mut WsClient) -> Vec<u8> {
    timeout(Duration::from_secs(3), async {
        loop {
            match ws.next().await {
                Some(Ok(TMsg::Binary(b))) => return b.to_vec(),
                Some(Ok(TMsg::Text(_))) | Some(Ok(TMsg::Ping(_))) | Some(Ok(TMsg::Pong(_))) => {}
                other => panic!("unexpected ws item while waiting for binary: {other:?}"),
            }
        }
    })
    .await
    .expect("timeout waiting for binary voice frame")
}

async fn assert_no_binary(ws: &mut WsClient, wait_ms: u64) {
    let res = timeout(Duration::from_millis(wait_ms), async {
        loop {
            match ws.next().await {
                Some(Ok(TMsg::Binary(b))) => panic!("unexpected binary frame: {} bytes", b.len()),
                Some(Ok(TMsg::Close(_))) | Some(Err(_)) | None => {
                    panic!("receiver unexpectedly disconnected while checking for silence");
                }
                Some(Ok(_)) => {}
            }
        }
    })
    .await;
    assert!(res.is_err(), "expected quiet timeout with no binary frames");
}

async fn wait_closed(ws: &mut WsClient) {
    timeout(Duration::from_secs(3), async {
        loop {
            match ws.next().await {
                Some(Ok(TMsg::Close(_))) | Some(Err(_)) | None => return,
                Some(Ok(_)) => {}
            }
        }
    })
    .await
    .expect("timeout waiting for connection close");
}

fn make_voice_frame(seq: u8, sample_count: u16) -> Vec<u8> {
    let mut b = vec![0u8; 7 + (sample_count as usize).div_ceil(2)];
    b[0] = VOICE_MAGIC;
    b[1] = seq;
    b[2..4].copy_from_slice(&1234i16.to_le_bytes());
    b[4] = 12;
    b[5..7].copy_from_slice(&sample_count.to_le_bytes());
    b[7] = 0xab;
    b
}

async fn http_get(port: u16, path: &str) -> String {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
    let req = format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n");
    stream.write_all(req.as_bytes()).await.unwrap();
    let mut resp = String::new();
    stream.read_to_string(&mut resp).await.unwrap();
    resp
}

#[tokio::test]
async fn full_relay_protocol_integration() {
    let origin = "https://ghosthugger.github.io";
    let (port, stop) = start_relay(Config::default()).await;

    // 1. Health check endpoint works on `/` and fallback paths like `/health`
    for path in ["/", "/health"] {
        let health = http_get(port, path).await;
        assert!(health.starts_with("HTTP/1.1 200 OK"));
        assert!(health.to_lowercase().contains("access-control-allow-origin: *"));
        assert!(health.to_lowercase().contains("cache-control: no-store"));
        assert!(health.ends_with(r#"{"ok":true,"players":0}"#));
    }

    // 2. Evil origin rejected
    let bad = connect_ws(port, "/ws", "https://evil.example").await;
    assert!(bad.is_err(), "disallowed origin must be rejected");

    // 3. Player A connects on `/` and B on `/ws`; messages before `hello` are ignored
    let mut a = connect_ws(port, "/", origin).await.unwrap();
    send_json(&mut a, json!({ "t": "chat", "text": "before hello" })).await;
    send_json(&mut a, json!({ "t": "hello", "name": "Anna" })).await;
    let wel_a = wait_json(&mut a, "welcome").await;
    let id_a = wel_a["you"].as_u64().unwrap() as u32;
    assert_eq!(wel_a["players"], json!([]));
    assert_eq!(wel_a["voice"], json!([]));

    let mut b = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut b, json!({ "t": "hello", "name": "Bertil" })).await;
    let wel_b = wait_json(&mut b, "welcome").await;
    let id_b = wel_b["you"].as_u64().unwrap() as u32;
    assert_eq!(wel_b["players"], json!([[id_a, "Anna"]]));
    let join_b = wait_json(&mut a, "join").await;
    assert_eq!(join_b["name"], "Bertil");

    let health2 = http_get(port, "/").await;
    assert!(health2.ends_with(r#"{"ok":true,"players":2}"#));

    // 4. State snapshot & rounding parity
    send_json(
        &mut a,
        json!({ "t": "s", "x": 10.123, "y": 2, "z": -5, "h": 1.5, "sp": 3, "ph": 7, "f": 1 }),
    )
    .await;
    let snap = wait_json(&mut b, "s").await;
    let row = &snap["p"][0];
    assert_eq!(row[0], id_a);
    assert_eq!(row[1], 10.12);
    assert_eq!(row[2], 2.0);
    assert_eq!(row[3], -5.0);
    assert_eq!(row[7], 1);

    // 5. Event broadcast
    send_json(&mut a, json!({ "t": "e", "k": "bellow" })).await;
    let ev = wait_json(&mut b, "e").await;
    assert_eq!(ev["n"], id_a);
    assert_eq!(ev["k"], "bellow");

    // 6. Chat broadcast + kindness filter + rate limit + malformed payload guard
    send_json(
        &mut a,
        json!({ "t": "chat", "text": "Hej Bertil, kom till bryggan!" }),
    )
    .await;
    let chat_a = wait_json(&mut a, "chat").await;
    let chat_b = wait_json(&mut b, "chat").await;
    assert_eq!(chat_a["name"], "Anna");
    assert_eq!(chat_b["text"], "Hej Bertil, kom till bryggan!");

    send_json(&mut a, json!({ "t": "chat", "text": "För snabbt!" })).await;
    let rate_err = wait_json(&mut a, "chat_err").await;
    assert_eq!(rate_err["code"], "rate");

    send_json(&mut a, json!({ "t": "chat", "text": { "toString": null } })).await;
    send_json(&mut a, json!({ "t": "voice", "on": "yes" })).await;

    // 7. Binary voice blocked while voice is off
    send_json(
        &mut b,
        json!({ "t": "s", "x": 12, "y": 2, "z": -5, "h": 0, "sp": 0, "ph": 0, "f": 0 }),
    )
    .await;
    tokio::time::sleep(Duration::from_millis(40)).await;
    a.send(TMsg::Binary(make_voice_frame(1, 20).into()))
        .await
        .unwrap();
    assert_no_binary(&mut b, 80).await;

    // 8. Voice opt-in & presence broadcast
    send_json(&mut a, json!({ "t": "voice", "on": true })).await;
    let v_on_b = wait_json(&mut b, "voice").await;
    assert_eq!(v_on_b, json!({ "t": "voice", "n": id_a, "on": true }));

    a.send(TMsg::Binary(make_voice_frame(2, 20).into()))
        .await
        .unwrap();
    assert_no_binary(&mut b, 80).await;

    send_json(&mut b, json!({ "t": "voice", "on": true })).await;
    let v_on_a = wait_json(&mut a, "voice").await;
    assert_eq!(v_on_a, json!({ "t": "voice", "n": id_b, "on": true }));

    // 9. Far away (> 95 m) must NOT relay
    send_json(
        &mut b,
        json!({ "t": "s", "x": 300, "y": 2, "z": -5, "h": 0, "sp": 0, "ph": 0, "f": 0 }),
    )
    .await;
    tokio::time::sleep(Duration::from_millis(40)).await;
    a.send(TMsg::Binary(make_voice_frame(3, 20).into()))
        .await
        .unwrap();
    assert_no_binary(&mut b, 80).await;

    // 10. Away / minigame (F_AWAY = 16) must NOT relay even when close
    send_json(
        &mut b,
        json!({ "t": "s", "x": 12, "y": 2, "z": -5, "h": 0, "sp": 0, "ph": 0, "f": 16 }),
    )
    .await;
    tokio::time::sleep(Duration::from_millis(40)).await;
    a.send(TMsg::Binary(make_voice_frame(4, 20).into()))
        .await
        .unwrap();
    assert_no_binary(&mut b, 80).await;

    // 11. Close & not away -> relays with trusted u32 LE sender ID prepended
    send_json(
        &mut b,
        json!({ "t": "s", "x": 25, "y": 2, "z": -5, "h": 0, "sp": 0, "ph": 0, "f": 0 }),
    )
    .await;
    tokio::time::sleep(Duration::from_millis(40)).await;
    a.send(TMsg::Binary(make_voice_frame(7, 20).into()))
        .await
        .unwrap();
    let got = wait_binary(&mut b).await;
    assert_eq!(got[0], VOICE_MAGIC);
    assert_eq!(u32::from_le_bytes([got[1], got[2], got[3], got[4]]), id_a);
    assert_eq!(got[5], 7);
    assert_eq!(i16::from_le_bytes([got[6], got[7]]), 1234);
    assert_eq!(got[8], 12);
    assert_eq!(u16::from_le_bytes([got[9], got[10]]), 20);
    assert_eq!(got[11], 0xab);

    // 12. Voice burst (> 26 frames) drops excess without kicking sender
    for i in 0..35u8 {
        a.send(TMsg::Binary(make_voice_frame(i, 20).into()))
            .await
            .unwrap();
    }
    send_json(
        &mut a,
        json!({ "t": "s", "x": 12, "y": 2, "z": -4, "h": 1, "sp": 2, "ph": 8, "f": 0 }),
    )
    .await;
    wait_json_matching(&mut b, "updated snapshot x=12", |v| {
        v.get("t").and_then(Value::as_str) == Some("s")
            && v["p"]
                .as_array()
                .is_some_and(|arr| arr.iter().any(|r| r[0] == id_a && r[1] == 12.0))
    })
    .await;

    // 13. Newcomer receives active voice list in welcome, then leaves cleanly
    let mut c = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut c, json!({ "t": "hello", "name": "Cesar" })).await;
    let wel_c = wait_json(&mut c, "welcome").await;
    let id_c = wel_c["you"].as_u64().unwrap() as u32;
    assert_eq!(wel_c["voice"], json!([id_a, id_b]));
    let _ = c.close(None).await;
    let left_c = wait_json_matching(&mut b, "leave C", |v| {
        v.get("t").and_then(Value::as_str) == Some("leave") && v["n"] == id_c
    })
    .await;
    assert_eq!(left_c["n"], id_c);

    // 14. Leave broadcast on A disconnect
    let _ = a.close(None).await;
    let left_a = wait_json_matching(&mut b, "leave A", |v| {
        v.get("t").and_then(Value::as_str) == Some("leave") && v["n"] == id_a
    })
    .await;
    assert_eq!(left_a["n"], id_a);

    let _ = stop.send(());
}

#[tokio::test]
async fn rejects_when_full() {
    let cfg = Config {
        max_players: 1,
        ..Config::default()
    };
    let (port, stop) = start_relay(cfg).await;
    let _a = connect_ws(port, "/ws", "http://localhost:8080")
        .await
        .unwrap();
    let b = connect_ws(port, "/ws", "http://localhost:8080").await;
    assert!(b.is_err(), "second player should be rejected when MAX_PLAYERS=1");
    let _ = stop.send(());
}

#[tokio::test]
async fn drops_invalid_json_oversized_and_flood() {
    let (port, stop) = start_relay(Config::default()).await;
    let origin = "http://localhost:8080";

    // Invalid JSON -> dropped
    let mut c1 = connect_ws(port, "/ws", origin).await.unwrap();
    c1.send(TMsg::Text("not json{".into())).await.unwrap();
    wait_closed(&mut c1).await;

    // Oversized payload (> 2048 bytes) -> dropped
    let mut c2 = connect_ws(port, "/ws", origin).await.unwrap();
    let big = "a".repeat(3000);
    let _ = c2.send(TMsg::Text(big.into())).await;
    wait_closed(&mut c2).await;

    // Gameplay message flood (> 30/s) -> dropped
    let mut c3 = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut c3, json!({ "t": "hello", "name": "Flood" })).await;
    let _ = wait_json(&mut c3, "welcome").await;
    for _ in 0..45 {
        if c3
            .send(TMsg::Text(
                json!({ "t": "s", "x": 1, "y": 1, "z": 1 }).to_string().into(),
            ))
            .await
            .is_err()
        {
            break;
        }
    }
    wait_closed(&mut c3).await;

    let _ = stop.send(());
}

#[tokio::test]
async fn drops_stale_player_and_broadcasts_leave() {
    let cfg = Config {
        stale_timeout: Duration::from_millis(250),
        ..Config::default()
    };
    let (port, stop) = start_relay(cfg).await;
    let origin = "http://localhost:8080";

    let mut a = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut a, json!({ "t": "hello", "name": "Stale" })).await;
    let id_a = wait_json(&mut a, "welcome").await["you"].as_u64().unwrap() as u32;

    let mut b = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut b, json!({ "t": "hello", "name": "Active" })).await;
    let _ = wait_json(&mut b, "welcome").await;

    // Keep B alive while A stays silent past stale_timeout.
    for _ in 0..5 {
        tokio::time::sleep(Duration::from_millis(80)).await;
        send_json(&mut b, json!({ "t": "s", "x": 0, "y": 0, "z": 0 })).await;
    }

    let left = wait_json_matching(&mut b, "stale leave", |v| {
        v.get("t").and_then(Value::as_str) == Some("leave") && v["n"] == id_a
    })
    .await;
    assert_eq!(left["n"], id_a);
    wait_closed(&mut a).await;

    let _ = stop.send(());
}

#[tokio::test]
async fn voice_fanout_caps_to_nearest_16() {
    let (port, stop) = start_relay(Config::default()).await;
    let origin = "http://localhost:8080";

    let mut speaker = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut speaker, json!({ "t": "hello", "name": "Speaker" })).await;
    let _ = wait_json(&mut speaker, "welcome").await;
    send_json(&mut speaker, json!({ "t": "voice", "on": true })).await;
    send_json(
        &mut speaker,
        json!({ "t": "s", "x": 0, "y": 0, "z": 0, "f": 0 }),
    )
    .await;

    // Connect 18 listeners at distances 5, 10, ..., 90 m (all within 95 m).
    let mut listeners = Vec::new();
    for i in 1..=18usize {
        let mut c = connect_ws(port, "/ws", origin).await.unwrap();
        send_json(&mut c, json!({ "t": "hello", "name": format!("L{i}") })).await;
        let _ = wait_json(&mut c, "welcome").await;
        send_json(&mut c, json!({ "t": "voice", "on": true })).await;
        send_json(
            &mut c,
            json!({ "t": "s", "x": (i * 5) as f64, "y": 0, "z": 0, "f": 0 }),
        )
        .await;
        listeners.push(c);
    }
    tokio::time::sleep(Duration::from_millis(80)).await;

    speaker
        .send(TMsg::Binary(make_voice_frame(9, 20).into()))
        .await
        .unwrap();

    // Nearest 16 (indices 0..16) receive the frame; farthest 2 (indices 16, 17) do not.
    for c in listeners.iter_mut().take(16) {
        let got = wait_binary(c).await;
        assert_eq!(got[5], 9);
    }
    for c in listeners.iter_mut().skip(16) {
        assert_no_binary(c, 80).await;
    }

    let _ = stop.send(());
}
