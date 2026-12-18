//! Core WebSocket + HTTP relay for The Elk of Bolmsö.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::extract::ws::rejection::WebSocketUpgradeRejection;
use axum::extract::ws::{CloseFrame, Message, Utf8Bytes, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Router;
use bytes::Bytes;
use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use serde_json::Value;
use tokio::sync::{mpsc, watch};
use tokio::time::timeout;

use crate::filter::{clean_chat, clean_name, origin_ok};
use crate::voice::{
    build_relay_frame, is_valid_voice_frame, F_AWAY, MAX_VOICE_FANOUT, VOICE_RANGE_SQ,
};

pub const TICK_MS: u64 = 100; // snapshot rate: 10 per second
pub const STALE_MS: u64 = 10_000; // a player silent this long is dropped
pub const PING_MS: u64 = 25_000; // keeps proxies from closing idle sockets
pub const MAX_PAYLOAD_BYTES: usize = 2048;

const MAX_MSGS_PER_S: f64 = 30.0; // gameplay state/events budget per player
const MAX_VOICE_PER_S: f64 = 26.0; // binary voice audio frame budget (50 ms = 20/s normal)
const MAX_RAW_PER_S: f64 = 100.0; // hard abuse cap across all message types
const MAX_VOICE_TOGGLES: f64 = 4.0; // burst allowance for voice on/off toggles (refills 1/s)
const CHAT_MIN_MS: u64 = 800; // chat rate limit per player
const EVENT_MIN_MS: u64 = 300; // event rate limit per player
const SEND_QUEUE_CAP: usize = 64; // bounded outbound queue per player
const VOICE_MIN_QUEUE_FREE: usize = 16; // drop voice frames if recipient queue is congested
const SNAPSHOT_MIN_QUEUE_FREE: usize = 8; // keep headroom for reliable control frames
const WRITE_TIMEOUT: Duration = Duration::from_secs(5);
const CLOSE_TIMEOUT: Duration = Duration::from_secs(2);

#[derive(Clone, Debug)]
pub struct Config {
    pub max_players: usize,
    pub allowed_origins: Vec<String>,
    pub stale_timeout: Duration,
    pub ping_interval: Duration,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            max_players: 64,
            allowed_origins: vec!["https://ghosthugger.github.io".to_owned()],
            stale_timeout: Duration::from_millis(STALE_MS),
            ping_interval: Duration::from_millis(PING_MS),
        }
    }
}

#[derive(Clone, Copy, Debug)]
struct ElkState {
    id: u32,
    x: f64,
    y: f64,
    z: f64,
    h: f64,
    sp: f64,
    ph: f64,
    f: u8,
}

impl ElkState {
    fn as_tuple(&self) -> (u32, f64, f64, f64, f64, f64, f64, u8) {
        (self.id, self.x, self.y, self.z, self.h, self.sp, self.ph, self.f)
    }
}

struct Player {
    name: String,
    st: Option<ElkState>,
    seen: Instant,
    joined: bool,
    alive: bool,
    budget: f64,
    raw_budget: f64,
    voice_budget: f64,
    voice_toggle_budget: f64,
    ev_at: Option<Instant>,
    chat_at: Option<Instant>,
    voice: bool,
    tx: mpsc::Sender<Message>,
    cancel: watch::Sender<bool>,
}

struct RelayInner {
    players: HashMap<u32, Player>,
    next_id: u32,
    shutting_down: bool,
}

pub struct Relay {
    config: Config,
    inner: Mutex<RelayInner>,
}

#[derive(Serialize)]
struct HealthBody {
    ok: bool,
    players: usize,
}

impl Relay {
    pub fn new(config: Config) -> Arc<Self> {
        let cap = config.max_players.min(128);
        Arc::new(Self {
            config,
            inner: Mutex::new(RelayInner {
                players: HashMap::with_capacity(cap),
                next_id: 1,
                shutting_down: false,
            }),
        })
    }

    pub fn is_full(&self) -> bool {
        let inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        inner.shutting_down || inner.players.len() >= self.config.max_players
    }

    pub fn shutdown_all(&self) {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        inner.shutting_down = true;
        for (_, p) in inner.players.drain() {
            let _ = p.cancel.send(true);
        }
    }

    pub fn joined_count(&self) -> usize {
        let inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        inner.players.values().filter(|p| p.joined).count()
    }

    fn alloc_player(&self) -> Option<(u32, mpsc::Receiver<Message>, watch::Receiver<bool>)> {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        if inner.shutting_down || inner.players.len() >= self.config.max_players {
            return None;
        }
        let id = loop {
            let candidate = inner.next_id;
            inner.next_id = candidate.wrapping_add(1);
            if inner.next_id == 0 {
                inner.next_id = 1;
            }
            if candidate != 0 && !inner.players.contains_key(&candidate) {
                break candidate;
            }
        };
        let (tx, rx) = mpsc::channel(SEND_QUEUE_CAP);
        let (cancel_tx, cancel_rx) = watch::channel(false);
        inner.players.insert(
            id,
            Player {
                name: "Älg".to_owned(),
                st: None,
                seen: Instant::now(),
                joined: false,
                alive: true,
                budget: MAX_MSGS_PER_S,
                raw_budget: MAX_RAW_PER_S,
                voice_budget: MAX_VOICE_PER_S,
                voice_toggle_budget: MAX_VOICE_TOGGLES,
                ev_at: None,
                chat_at: None,
                voice: false,
                tx,
                cancel: cancel_tx,
            },
        );
        Some((id, rx, cancel_rx))
    }

    fn mark_pong(&self, id: u32) {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(p) = inner.players.get_mut(&id) {
            p.alive = true;
        }
    }

    fn drop_player(&self, id: u32) {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        drop_players_locked(&mut inner.players, vec![id]);
    }

    /// Handles one incoming binary voice frame. Returns `false` if the player should be dropped.
    fn handle_binary(&self, id: u32, data: &[u8]) -> bool {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let (sx, sy, sz) = {
            let Some(p) = inner.players.get_mut(&id) else {
                return false;
            };
            p.raw_budget -= 1.0;
            if p.raw_budget < 0.0 {
                return false;
            }
            if !p.joined || !p.voice || p.voice_budget < 1.0 {
                return true;
            }
            if !is_valid_voice_frame(data) {
                return true;
            }
            p.seen = Instant::now();
            let Some(st) = p.st else {
                return true;
            };
            if (st.f & F_AWAY) != 0 {
                return true;
            }
            p.voice_budget -= 1.0;
            (st.x, st.y, st.z)
        };

        let mut targets: Vec<(f64, mpsc::Sender<Message>)> = Vec::new();
        for (&k, o) in &inner.players {
            if k == id || !o.joined || !o.voice {
                continue;
            }
            if o.tx.capacity() < VOICE_MIN_QUEUE_FREE {
                continue;
            }
            let Some(st) = o.st else {
                continue;
            };
            if (st.f & F_AWAY) != 0 {
                continue;
            }
            let dx = st.x - sx;
            let dy = st.y - sy;
            let dz = st.z - sz;
            let d2 = dx * dx + dy * dy + dz * dz;
            if d2 <= VOICE_RANGE_SQ {
                targets.push((d2, o.tx.clone()));
            }
        }

        if targets.is_empty() {
            return true;
        }
        if targets.len() > MAX_VOICE_FANOUT {
            targets.sort_by(|a, b| a.0.total_cmp(&b.0));
            targets.truncate(MAX_VOICE_FANOUT);
        }

        let frame = build_relay_frame(id, data);
        for (_, tx) in targets {
            let _ = tx.try_send(Message::Binary(frame.clone()));
        }
        true
    }

    /// Handles one incoming JSON text frame. Returns `false` if the player should be dropped.
    fn handle_text(&self, id: u32, raw: &str) -> bool {
        // Check budgets before JSON parsing to protect CPU under flood.
        {
            let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            let Some(p) = inner.players.get_mut(&id) else {
                return false;
            };
            p.raw_budget -= 1.0;
            if p.raw_budget < 0.0 {
                return false;
            }
            p.budget -= 1.0;
            if p.budget < 0.0 {
                return false;
            }
        }

        let Ok(val) = serde_json::from_str::<Value>(raw) else {
            return false;
        };
        let Some(obj) = val.as_object() else {
            return true;
        };

        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let now = Instant::now();
        {
            let Some(p) = inner.players.get_mut(&id) else {
                return false;
            };
            p.seen = now;
        }

        let Some(t) = obj.get("t").and_then(Value::as_str) else {
            return true;
        };

        match t {
            "hello" => {
                let already_joined = inner.players.get(&id).is_none_or(|p| p.joined);
                if already_joined {
                    return true;
                }
                let name = clean_name(obj.get("name").and_then(Value::as_str));
                let mut others: Vec<(u32, String)> = Vec::new();
                let mut voice: Vec<u32> = Vec::new();
                for (&k, o) in &inner.players {
                    if k != id && o.joined {
                        others.push((k, o.name.clone()));
                        if o.voice {
                            voice.push(k);
                        }
                    }
                }
                others.sort_by_key(|(k, _)| *k);
                voice.sort_unstable();

                let tx = {
                    let Some(p) = inner.players.get_mut(&id) else {
                        return false;
                    };
                    p.name = name.clone();
                    p.joined = true;
                    p.tx.clone()
                };
                let welcome = text_msg(&serde_json::json!({
                    "t": "welcome",
                    "you": id,
                    "players": others,
                    "voice": voice,
                }));
                if tx.try_send(welcome).is_err() {
                    return false;
                }
                let join_msg = text_msg(&serde_json::json!({
                    "t": "join",
                    "n": id,
                    "name": name,
                }));
                broadcast_reliable_locked(&mut inner.players, join_msg, Some(id));
            }
            "s" => {
                let Some(p) = inner.players.get_mut(&id) else {
                    return false;
                };
                if !p.joined {
                    return true;
                }
                let (Some(x), Some(y), Some(z)) = (
                    quantize_num(obj.get("x"), 50_000.0),
                    quantize_num(obj.get("y"), 2_000.0),
                    quantize_num(obj.get("z"), 50_000.0),
                ) else {
                    return true;
                };
                let h = quantize_num(obj.get("h"), 1_000.0).unwrap_or(0.0);
                let sp = quantize_num(obj.get("sp"), 100.0).unwrap_or(0.0);
                let ph = quantize_num(obj.get("ph"), 1_000_000.0).unwrap_or(0.0);
                let f = parse_flags(obj.get("f"));
                p.st = Some(ElkState { id, x, y, z, h, sp, ph, f });
            }
            "e" => {
                let Some(k) = obj.get("k").and_then(Value::as_str) else {
                    return true;
                };
                if k != "bellow" && k != "ram" {
                    return true;
                }
                {
                    let Some(p) = inner.players.get_mut(&id) else {
                        return false;
                    };
                    if !p.joined {
                        return true;
                    }
                    if let Some(prev) = p.ev_at {
                        if now.duration_since(prev) < Duration::from_millis(EVENT_MIN_MS) {
                            return true;
                        }
                    }
                    p.ev_at = Some(now);
                }
                let msg = text_msg(&serde_json::json!({ "t": "e", "n": id, "k": k }));
                broadcast_best_effort_locked(&inner.players, msg, Some(id));
            }
            "chat" => {
                let Some(raw_text) = obj.get("text").and_then(Value::as_str) else {
                    return true;
                };
                let sender_name = {
                    let Some(p) = inner.players.get_mut(&id) else {
                        return false;
                    };
                    if !p.joined {
                        return true;
                    }
                    if let Some(prev) = p.chat_at {
                        if now.duration_since(prev) < Duration::from_millis(CHAT_MIN_MS) {
                            let err = text_msg(&serde_json::json!({ "t": "chat_err", "code": "rate" }));
                            let _ = p.tx.try_send(err);
                            return true;
                        }
                    }
                    let text = clean_chat(Some(raw_text));
                    if text.is_empty() {
                        let err = text_msg(&serde_json::json!({ "t": "chat_err", "code": "empty" }));
                        let _ = p.tx.try_send(err);
                        return true;
                    }
                    p.chat_at = Some(now);
                    (p.name.clone(), text)
                };
                let msg = text_msg(&serde_json::json!({
                    "t": "chat",
                    "n": id,
                    "name": sender_name.0,
                    "text": sender_name.1,
                }));
                broadcast_best_effort_locked(&inner.players, msg, None);
            }
            "voice" => {
                let Some(on) = obj.get("on").and_then(Value::as_bool) else {
                    return true;
                };
                let changed = {
                    let Some(p) = inner.players.get_mut(&id) else {
                        return false;
                    };
                    if !p.joined || p.voice == on {
                        false
                    } else {
                        if on {
                            if p.voice_toggle_budget < 1.0 {
                                return true;
                            }
                            p.voice_toggle_budget -= 1.0;
                        }
                        p.voice = on;
                        true
                    }
                };
                if changed {
                    let msg = text_msg(&serde_json::json!({ "t": "voice", "n": id, "on": on }));
                    broadcast_reliable_locked(&mut inner.players, msg, Some(id));
                }
            }
            _ => {}
        }
        true
    }

    /// Runs every `TICK_MS`: refills rate budgets, drops stale players, and sends 10 Hz snapshots.
    fn tick(&self) {
        let now = Instant::now();
        let tick_sec = TICK_MS as f64 / 1000.0;
        let stale = self.config.stale_timeout;

        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let mut stale_ids = Vec::new();
        let mut all_states: Vec<ElkState> = Vec::with_capacity(inner.players.len());

        for (&id, p) in &mut inner.players {
            p.budget = (p.budget + MAX_MSGS_PER_S * tick_sec).min(MAX_MSGS_PER_S);
            p.raw_budget = (p.raw_budget + MAX_RAW_PER_S * tick_sec).min(MAX_RAW_PER_S);
            p.voice_budget = (p.voice_budget + MAX_VOICE_PER_S * tick_sec).min(MAX_VOICE_PER_S);
            p.voice_toggle_budget = (p.voice_toggle_budget + tick_sec).min(MAX_VOICE_TOGGLES);

            if now.duration_since(p.seen) > stale {
                stale_ids.push(id);
                continue;
            }
            if p.joined {
                if let Some(st) = p.st {
                    all_states.push(st);
                }
            }
        }

        if !stale_ids.is_empty() {
            drop_players_locked(&mut inner.players, stale_ids);
        }

        if all_states.is_empty() {
            return;
        }

        let mut others_buf = Vec::with_capacity(all_states.len());
        for (&id, p) in &inner.players {
            if !p.joined || p.tx.capacity() < SNAPSHOT_MIN_QUEUE_FREE {
                continue;
            }
            others_buf.clear();
            for st in &all_states {
                if st.id != id {
                    others_buf.push(st.as_tuple());
                }
            }
            if !others_buf.is_empty() {
                let snap = text_msg(&serde_json::json!({ "t": "s", "p": &others_buf }));
                let _ = p.tx.try_send(snap);
            }
        }
    }

    /// Runs every `ping_interval`: drops unresponsive connections and queues WebSocket pings.
    fn ping_all(&self) {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let mut dead_ids = Vec::new();
        for (&id, p) in &mut inner.players {
            if !p.alive {
                dead_ids.push(id);
                continue;
            }
            p.alive = false;
            if p.tx.try_send(Message::Ping(Bytes::new())).is_err() {
                dead_ids.push(id);
            }
        }
        if !dead_ids.is_empty() {
            drop_players_locked(&mut inner.players, dead_ids);
        }
    }
}

fn text_msg(val: &Value) -> Message {
    Message::Text(Utf8Bytes::from(val.to_string()))
}

/// Sends a best-effort message (`e`, `chat`) without disconnecting slow receivers.
fn broadcast_best_effort_locked(players: &HashMap<u32, Player>, msg: Message, except: Option<u32>) {
    for (&id, p) in players {
        if Some(id) != except && p.joined {
            let _ = p.tx.try_send(msg.clone());
        }
    }
}

/// Sends a membership/presence control message (`join`, `leave`, `voice`).
/// If a recipient's queue is full, that recipient is disconnected so it can cleanly resync on reconnect
/// instead of keeping ghost elks or missing players.
fn broadcast_reliable_locked(players: &mut HashMap<u32, Player>, msg: Message, except: Option<u32>) {
    let mut overloaded = Vec::new();
    for (&id, p) in players.iter() {
        if Some(id) != except && p.joined && p.tx.try_send(msg.clone()).is_err() {
            overloaded.push(id);
        }
    }
    if !overloaded.is_empty() {
        drop_players_locked(players, overloaded);
    }
}

/// Iteratively removes players, cancels their tasks, and broadcasts `leave` (dropping any overloaded recipients too).
fn drop_players_locked(players: &mut HashMap<u32, Player>, mut pending: Vec<u32>) {
    while let Some(id) = pending.pop() {
        let Some(p) = players.remove(&id) else {
            continue;
        };
        let _ = p.cancel.send(true);
        if p.joined {
            let msg = text_msg(&serde_json::json!({ "t": "leave", "n": id }));
            for (&other_id, other) in players.iter() {
                if other.joined && other.tx.try_send(msg.clone()).is_err() {
                    pending.push(other_id);
                }
            }
        }
    }
}

/// Quantizes a finite number to 2 decimal places using JS `Math.round` tie-breaking (+infinity).
fn quantize_num(v: Option<&Value>, lim: f64) -> Option<f64> {
    let n = v?.as_f64()?;
    if !n.is_finite() || n.abs() > lim {
        return None;
    }
    let rounded = (n * 100.0 + 0.5).floor() / 100.0;
    Some(if rounded == 0.0 { 0.0 } else { rounded })
}

fn parse_flags(v: Option<&Value>) -> u8 {
    let Some(v) = v else {
        return 0;
    };
    if let Some(i) = v.as_i64() {
        return i as u8;
    }
    if let Some(f) = v.as_f64() {
        if f.is_finite() {
            // Modulo 2^32 truncation matching JS `(f | 0) & 255`.
            let wrapped = f.trunc().rem_euclid(4_294_967_296.0) as u32;
            return wrapped as u8;
        }
    }
    0
}

pub fn router(relay: Arc<Relay>) -> Router {
    Router::new()
        .fallback(root_handler)
        .with_state(relay)
}

async fn root_handler(
    State(relay): State<Arc<Relay>>,
    headers: HeaderMap,
    ws: Result<WebSocketUpgrade, WebSocketUpgradeRejection>,
) -> Response {
    if let Ok(ws) = ws {
        return upgrade_ws(relay, headers, ws);
    }
    let body = serde_json::to_string(&HealthBody {
        ok: true,
        players: relay.joined_count(),
    })
    .unwrap_or_else(|_| r#"{"ok":true,"players":0}"#.to_owned());
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "application/json"),
            (header::CACHE_CONTROL, "no-store"),
            (header::ACCESS_CONTROL_ALLOW_ORIGIN, "*"),
        ],
        body,
    )
        .into_response()
}

fn upgrade_ws(relay: Arc<Relay>, headers: HeaderMap, ws: WebSocketUpgrade) -> Response {
    let origin = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok());
    if !origin_ok(origin, &relay.config.allowed_origins) {
        return (StatusCode::FORBIDDEN, "origin").into_response();
    }
    if relay.is_full() {
        return (StatusCode::SERVICE_UNAVAILABLE, "full").into_response();
    }

    ws.max_message_size(MAX_PAYLOAD_BYTES)
        .max_frame_size(MAX_PAYLOAD_BYTES)
        .on_upgrade(move |mut socket| async move {
            let Some((id, rx, cancel_rx)) = relay.alloc_player() else {
                let _ = timeout(
                    CLOSE_TIMEOUT,
                    socket.send(Message::Close(Some(CloseFrame {
                        code: 1013,
                        reason: Utf8Bytes::from_static("full"),
                    }))),
                )
                .await;
                return;
            };
            handle_socket(relay, id, socket, rx, cancel_rx).await;
        })
}

async fn handle_socket(
    relay: Arc<Relay>,
    id: u32,
    socket: WebSocket,
    mut out_rx: mpsc::Receiver<Message>,
    mut cancel_rx: watch::Receiver<bool>,
) {
    let (mut ws_tx, mut ws_rx) = socket.split();
    let mut writer_cancel = cancel_rx.clone();

    let mut writer = tokio::spawn(async move {
        loop {
            let msg = tokio::select! {
                biased;
                _ = writer_cancel.changed() => {
                    let _ = timeout(
                        CLOSE_TIMEOUT,
                        ws_tx.send(Message::Close(Some(CloseFrame {
                            code: 1000,
                            reason: Utf8Bytes::from_static("bye"),
                        }))),
                    )
                    .await;
                    let _ = timeout(CLOSE_TIMEOUT, ws_tx.close()).await;
                    break;
                }
                msg = out_rx.recv() => match msg {
                    Some(m) => m,
                    None => break,
                }
            };

            let send_res = tokio::select! {
                biased;
                _ = writer_cancel.changed() => {
                    let _ = timeout(CLOSE_TIMEOUT, ws_tx.close()).await;
                    break;
                }
                res = timeout(WRITE_TIMEOUT, ws_tx.send(msg)) => res,
            };

            match send_res {
                Ok(Ok(())) => {}
                Ok(Err(_)) | Err(_) => break,
            }
        }
    });

    loop {
        tokio::select! {
            biased;
            _ = cancel_rx.changed() => break,
            next = ws_rx.next() => {
                match next {
                    Some(Ok(Message::Text(text))) => {
                        if !relay.handle_text(id, text.as_str()) {
                            break;
                        }
                    }
                    Some(Ok(Message::Binary(data))) => {
                        if !relay.handle_binary(id, &data) {
                            break;
                        }
                    }
                    Some(Ok(Message::Pong(_))) => {
                        relay.mark_pong(id);
                    }
                    Some(Ok(Message::Ping(_))) => {
                        // tungstenite queues the Pong reply automatically.
                    }
                    Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                }
            }
        }
    }

    relay.drop_player(id);
    if timeout(CLOSE_TIMEOUT, &mut writer).await.is_err() {
        writer.abort();
    }
}

/// Spawns the 10 Hz snapshot/budget loop and the keep-alive ping loop.
pub fn spawn_background_tasks(
    relay: Arc<Relay>,
    mut shutdown: watch::Receiver<bool>,
) -> (tokio::task::JoinHandle<()>, tokio::task::JoinHandle<()>) {
    let tick_relay = Arc::clone(&relay);
    let mut tick_shutdown = shutdown.clone();
    let tick_task = tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_millis(TICK_MS));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            tokio::select! {
                _ = tick_shutdown.changed() => break,
                _ = interval.tick() => tick_relay.tick(),
            }
        }
    });

    let ping_interval = relay.config.ping_interval;
    let ping_task = tokio::spawn(async move {
        let mut interval = tokio::time::interval(ping_interval);
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        interval.tick().await; // skip immediate first tick
        loop {
            tokio::select! {
                _ = shutdown.changed() => break,
                _ = interval.tick() => relay.ping_all(),
            }
        }
    });

    (tick_task, ping_task)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_quantize_num_js_tie_breaking() {
        assert_eq!(quantize_num(Some(&serde_json::json!(10.123)), 50_000.0), Some(10.12));
        assert_eq!(quantize_num(Some(&serde_json::json!(-1.125)), 50_000.0), Some(-1.12));
        assert_eq!(quantize_num(Some(&serde_json::json!(-0.005)), 50_000.0), Some(0.0));
        assert_eq!(quantize_num(Some(&serde_json::json!(99_999.0)), 50_000.0), None);
    }
}
