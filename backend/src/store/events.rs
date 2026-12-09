use super::{Conn, new_id};
use crate::{
    domain::event::{Event, EventSummary},
    error::Result,
};

pub async fn insert(conn: &mut Conn, name: &str) -> Result<Event> {
    let id = new_id();
    let created_at: i64 = sqlx::query_scalar(
        "INSERT INTO events (id, name, created_at) VALUES (?, ?, unixepoch()) RETURNING created_at",
    )
    .bind(&id)
    .bind(name)
    .fetch_one(conn)
    .await?;
    Ok(Event {
        id,
        name: name.to_owned(),
        created_at,
    })
}

pub async fn get(conn: &mut Conn, id: &str) -> Result<Option<Event>> {
    let row: Option<(String, String, i64)> =
        sqlx::query_as("SELECT id, name, created_at FROM events WHERE id = ?")
            .bind(id)
            .fetch_optional(conn)
            .await?;
    Ok(row.map(|(id, name, created_at)| Event {
        id,
        name,
        created_at,
    }))
}

pub async fn list(conn: &mut Conn) -> Result<Vec<EventSummary>> {
    let rows: Vec<(String, String, i64, i64)> = sqlx::query_as(
        "SELECT e.id, e.name, e.created_at, (SELECT COUNT(*) FROM boards b WHERE b.event_id = e.id)
         FROM events e ORDER BY e.created_at DESC, e.rowid DESC",
    )
    .fetch_all(conn)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(id, name, created_at, board_count)| EventSummary {
            event: Event {
                id,
                name,
                created_at,
            },
            board_count,
        })
        .collect())
}

/// Deletes the event; its boards, questions, options and answers go with it (ON DELETE CASCADE).
pub async fn delete(conn: &mut Conn, id: &str) -> Result<()> {
    sqlx::query("DELETE FROM events WHERE id = ?")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}
