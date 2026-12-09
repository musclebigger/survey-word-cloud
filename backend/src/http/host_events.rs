use super::{State, session::HostSession};
use crate::{
    domain::{
        effect::{self, Effect},
        event::{Event, EventSummary},
    },
    error::Result,
    service::events::{EventDetail, NewEvent},
};
use axum::{
    Json,
    extract::{Path, State as AxumState},
    http::StatusCode,
};

pub async fn effects(_: HostSession) -> Json<&'static [Effect]> {
    Json(effect::CATALOG)
}

pub async fn list(
    AxumState(state): AxumState<State>,
    _: HostSession,
) -> Result<Json<Vec<EventSummary>>> {
    Ok(Json(state.app.list_events().await?))
}

pub async fn create(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Json(input): Json<NewEvent>,
) -> Result<(StatusCode, Json<Event>)> {
    Ok((
        StatusCode::CREATED,
        Json(state.app.create_event(input).await?),
    ))
}

pub async fn detail(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path(event): Path<String>,
) -> Result<Json<EventDetail>> {
    Ok(Json(state.app.event_detail(&event).await?))
}

pub async fn delete(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path(event): Path<String>,
) -> Result<StatusCode> {
    state.app.delete_event(&event).await?;
    Ok(StatusCode::NO_CONTENT)
}
