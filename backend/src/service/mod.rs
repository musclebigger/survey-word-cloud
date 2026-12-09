//! Use cases. Each public method is one operation: it validates input with domain rules, runs
//! the store calls in one transaction, and publishes change notifications. Transport-agnostic.

pub mod auth;
pub mod boards;
pub mod events;
pub mod participation;
pub mod updates;

use crate::domain::board::Board;
use sqlx::SqlitePool;
use std::sync::Arc;
use updates::{Topic, Updates};

#[derive(Clone)]
pub struct App {
    pool: SqlitePool,
    updates: Updates,
    password_hash: Arc<str>,
}

impl App {
    pub fn new(pool: SqlitePool, password_hash: String) -> Self {
        Self {
            pool,
            updates: Updates::default(),
            password_hash: password_hash.into(),
        }
    }

    pub fn updates(&self) -> &Updates {
        &self.updates
    }

    /// A board's content, status or answers changed: notify its screen and its event page.
    fn board_changed(&self, board: &Board) {
        self.updates.publish(&Topic::Board(board.id.clone()));
        self.updates.publish(&Topic::Event(board.event_id.clone()));
    }
}
