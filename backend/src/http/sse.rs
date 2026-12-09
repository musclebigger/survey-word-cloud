//! Server-sent events: `ready` once, then `changed` whenever the topic changes. Clients
//! re-read the data on each event.

use super::{State, session::HostSession};
use crate::{error::Result, service::updates::Topic};
use axum::{
    extract::{Path, State as AxumState},
    response::{
        IntoResponse,
        sse::{Event, KeepAlive, Sse},
    },
};
use std::{convert::Infallible, time::Duration};
use tokio::sync::watch;

/// Coalesces bursts (e.g. many votes at once) into one notification.
const DEBOUNCE: Duration = Duration::from_millis(150);

fn stream(mut updates: watch::Receiver<u64>) -> impl IntoResponse {
    let events = async_stream::stream! {
        let version = *updates.borrow_and_update();
        yield Ok::<_, Infallible>(Event::default().event("ready").data(version.to_string()));
        while updates.changed().await.is_ok() {
            tokio::time::sleep(DEBOUNCE).await;
            let version = *updates.borrow_and_update();
            yield Ok(Event::default().event("changed").data(version.to_string()));
        }
    };
    Sse::new(events).keep_alive(KeepAlive::default())
}

pub async fn board_updates(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path(board): Path<String>,
) -> Result<impl IntoResponse> {
    state.app.ensure_board(&board).await?;
    Ok(stream(state.app.updates().subscribe(Topic::Board(board))))
}

pub async fn event_updates(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path(event): Path<String>,
) -> Result<impl IntoResponse> {
    state.app.ensure_event(&event).await?;
    Ok(stream(state.app.updates().subscribe(Topic::Event(event))))
}
