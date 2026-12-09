use super::{App, updates::Topic};
use crate::{
    domain::{
        board::BoardSummary,
        event::{Event, EventSummary, MAX_NAME},
        text,
    },
    error::{Error, Result},
    store::{boards, events},
};
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
pub struct NewEvent {
    pub name: String,
}

#[derive(Debug, Serialize)]
pub struct EventDetail {
    #[serde(flatten)]
    pub event: Event,
    pub boards: Vec<BoardSummary>,
}

impl App {
    pub async fn create_event(&self, input: NewEvent) -> Result<Event> {
        let name = text::required(&input.name, MAX_NAME, "invalid_name")?;
        let mut conn = self.pool.acquire().await?;
        events::insert(&mut conn, &name).await
    }

    pub async fn list_events(&self) -> Result<Vec<EventSummary>> {
        let mut conn = self.pool.acquire().await?;
        events::list(&mut conn).await
    }

    pub async fn event_detail(&self, event_id: &str) -> Result<EventDetail> {
        let mut tx = self.pool.begin().await?;
        let event = events::get(&mut tx, event_id)
            .await?
            .ok_or(Error::NotFound("event_not_found"))?;
        let boards = boards::list_for_event(&mut tx, event_id).await?;
        tx.commit().await?;
        Ok(EventDetail { event, boards })
    }

    /// Deletes the event with all its boards and answers.
    pub async fn delete_event(&self, event_id: &str) -> Result<()> {
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        events::get(&mut tx, event_id)
            .await?
            .ok_or(Error::NotFound("event_not_found"))?;
        let boards = boards::list_for_event(&mut tx, event_id).await?;
        events::delete(&mut tx, event_id).await?;
        tx.commit().await?;
        for summary in boards {
            self.updates.publish(&Topic::Board(summary.board.id));
        }
        self.updates.publish(&Topic::Event(event_id.to_owned()));
        Ok(())
    }

    pub async fn ensure_event(&self, event_id: &str) -> Result<()> {
        let mut conn = self.pool.acquire().await?;
        events::get(&mut conn, event_id)
            .await?
            .map(|_| ())
            .ok_or(Error::NotFound("event_not_found"))
    }
}
