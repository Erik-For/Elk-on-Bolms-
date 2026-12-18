pub mod filter;
pub mod relay;
pub mod voice;

use std::future::Future;
use std::io;

use tokio::net::TcpListener;
use tokio::sync::watch;

use crate::relay::{router, spawn_background_tasks, Config, Relay};

/// Runs the multiplayer relay server on `listener` until `shutdown` resolves.
pub async fn serve<F>(listener: TcpListener, config: Config, shutdown: F) -> io::Result<()>
where
    F: Future<Output = ()> + Send + 'static,
{
    let relay = Relay::new(config);
    let (stop_tx, stop_rx) = watch::channel(false);
    let (tick_task, ping_task) = spawn_background_tasks(relay.clone(), stop_rx);

    let app = router(relay.clone());
    let result = axum::serve(listener, app)
        .with_graceful_shutdown(async move {
            shutdown.await;
            let _ = stop_tx.send(true);
            relay.shutdown_all();
        })
        .await;

    let _ = tick_task.await;
    let _ = ping_task.await;
    result
}
