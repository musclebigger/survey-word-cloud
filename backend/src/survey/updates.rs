use super::participant;
use crate::{State, auth, error::Result};
use axum::{
    extract::{Path, State as AxumState},
    response::{
        IntoResponse,
        sse::{Event, KeepAlive, Sse},
    },
};
use axum_extra::extract::cookie::CookieJar;
use std::{
    collections::HashMap,
    convert::Infallible,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::sync::watch;

#[derive(Clone, Default)]
pub struct Updates(Arc<Mutex<HashMap<String, watch::Sender<u64>>>>);

impl Updates {
    fn listen(&self, event: &str) -> watch::Receiver<u64> {
        self.0
            .lock()
            .expect("updates lock")
            .entry(event.to_owned())
            .or_insert_with(|| watch::channel(0).0)
            .subscribe()
    }

    pub fn changed(&self, event: &str) {
        if let Some(sender) = self.0.lock().expect("updates lock").get(event) {
            sender.send_modify(|version| *version += 1);
        }
    }
}

pub async fn stream(
    AxumState(state): AxumState<State>,
    Path(event): Path<String>,
    jar: CookieJar,
) -> Result<impl IntoResponse> {
    auth::require(&state, &jar).await?;
    participant::ensure_event(&state, &event).await?;
    let mut updates = state.updates.listen(&event);
    let stream = async_stream::stream! {
        let version = *updates.borrow_and_update();
        yield Ok::<_, Infallible>(Event::default().event("ready").data(version.to_string()));
        while updates.changed().await.is_ok() {
            tokio::time::sleep(Duration::from_millis(150)).await;
            let version = *updates.borrow_and_update();
            yield Ok(Event::default().event("changed").data(version.to_string()));
        }
    };
    Ok(Sse::new(stream).keep_alive(KeepAlive::default()))
}
