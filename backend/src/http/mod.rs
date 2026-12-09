//! HTTP transport: routing, extractors, status codes, cookies, SSE. Business rules live in
//! `service`; handlers only translate between HTTP and service calls.

mod error;
mod guest;
mod host_boards;
mod host_events;
mod session;
mod sse;

use crate::service::App;
use axum::{
    Router,
    extract::DefaultBodyLimit,
    routing::{get, patch, post, put},
};
use tower_http::trace::TraceLayer;

#[derive(Clone)]
pub struct State {
    pub app: App,
    pub secure_cookies: bool,
}

pub fn router(state: State) -> Router {
    Router::new()
        .route("/healthz", get(|| async { "ok" }))
        // Host
        .route("/api/host/login", post(session::login))
        .route(
            "/api/host/events",
            get(host_events::list).post(host_events::create),
        )
        .route(
            "/api/host/events/{event}",
            get(host_events::detail).delete(host_events::delete),
        )
        .route("/api/host/events/{event}/boards", post(host_boards::create))
        .route("/api/host/events/{event}/updates", get(sse::event_updates))
        .route(
            "/api/host/boards/{board}",
            get(host_boards::detail)
                .patch(host_boards::update)
                .delete(host_boards::delete),
        )
        .route(
            "/api/host/boards/{board}/questions",
            put(host_boards::replace_questions),
        )
        .route(
            "/api/host/boards/{board}/questions/{question}",
            patch(host_boards::update_question),
        )
        .route("/api/host/boards/{board}/open", post(host_boards::open))
        .route("/api/host/boards/{board}/close", post(host_boards::close))
        .route(
            "/api/host/boards/{board}/answers/clear",
            post(host_boards::clear_answers),
        )
        .route(
            "/api/host/boards/{board}/results",
            get(host_boards::results),
        )
        .route("/api/host/boards/{board}/updates", get(sse::board_updates))
        // Participants
        .route("/api/boards/{board}", get(guest::board))
        .route("/api/boards/{board}/join", post(guest::join))
        .route("/api/boards/{board}/submissions", post(guest::submit))
        .layer(DefaultBodyLimit::max(16 * 1024))
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}
