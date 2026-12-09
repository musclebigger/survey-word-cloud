mod collection;
mod host;
mod parallel;
mod participant;
mod results;
mod updates;

use crate::State;
use axum::{
    Router,
    routing::{get, post},
};
use serde::Serialize;
pub(crate) use updates::Updates;

#[derive(Serialize, sqlx::FromRow)]
struct Question {
    id: String,
    prompt: String,
    is_open: bool,
}

pub fn routes() -> Router<State> {
    Router::new()
        .route(
            "/api/host/events/{event}/question-set",
            post(parallel::publish),
        )
        .route(
            "/api/host/events/{event}/question-set/close",
            post(parallel::close),
        )
        .route("/api/host/events/{event}/boards", get(parallel::results))
        .route(
            "/api/host/events/{event}/submissions/clear",
            post(parallel::clear),
        )
        .route(
            "/api/events/{event}/questions",
            get(parallel::guest_questions),
        )
        .route("/api/host/events", post(host::create))
        .route("/api/host/events/{event}/questions", post(host::publish))
        .route(
            "/api/host/events/{event}/questions/{question}/close",
            post(host::close),
        )
        .route("/api/host/events/{event}/results", get(results::results))
        .route("/api/host/events/{event}/updates", get(updates::stream))
        .route("/api/events/{event}/join", post(participant::join))
        .route("/api/events/{event}/question", get(participant::current))
        .route("/api/events/{event}/submissions", post(participant::submit))
}
