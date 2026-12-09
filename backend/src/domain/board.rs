use crate::error::{Error, Result};
use serde::Serialize;

pub const MAX_TITLE: usize = 120;
/// Questions on one board, i.e. stages side by side on its projector screen.
pub const MAX_QUESTIONS: usize = 4;

pub fn check_question_count(count: usize) -> Result<()> {
    match count {
        0 => Err(Error::Invalid("questions_required")),
        count if count > MAX_QUESTIONS => Err(Error::Invalid("too_many_questions")),
        _ => Ok(()),
    }
}

/// Lifecycle of a board. Participants can only answer while it is `Open`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum BoardStatus {
    Draft,
    Open,
    Closed,
}

impl BoardStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Draft => "draft",
            Self::Open => "open",
            Self::Closed => "closed",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "draft" => Some(Self::Draft),
            "open" => Some(Self::Open),
            "closed" => Some(Self::Closed),
            _ => None,
        }
    }
}

/// An ordered list of questions with its own QR code and projector screen. Questions are
/// versioned: publishing creates a new version, earlier versions and their answers are kept.
#[derive(Debug, Clone, Serialize)]
pub struct Board {
    pub id: String,
    pub event_id: String,
    pub title: String,
    pub status: BoardStatus,
    /// The published version of the questions; participants, screen and results use only this.
    pub version: i64,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct BoardSummary {
    #[serde(flatten)]
    pub board: Board,
    pub question_count: i64,
    pub answer_count: i64,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_round_trips() {
        for status in [BoardStatus::Draft, BoardStatus::Open, BoardStatus::Closed] {
            assert_eq!(BoardStatus::parse(status.as_str()), Some(status));
        }
        assert_eq!(BoardStatus::parse("archived"), None);
    }

    #[test]
    fn question_count_is_bounded() {
        assert_eq!(
            check_question_count(0),
            Err(Error::Invalid("questions_required"))
        );
        assert!(check_question_count(1).is_ok());
        assert!(check_question_count(MAX_QUESTIONS).is_ok());
        assert_eq!(
            check_question_count(MAX_QUESTIONS + 1),
            Err(Error::Invalid("too_many_questions"))
        );
    }
}
