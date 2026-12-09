use serde::Serialize;

pub const MAX_TITLE: usize = 120;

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

/// An effect bound to an ordered list of questions, with its own QR and projector screen.
#[derive(Debug, Clone, Serialize)]
pub struct Board {
    pub id: String,
    pub event_id: String,
    pub title: String,
    pub effect_id: String,
    pub status: BoardStatus,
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
}
