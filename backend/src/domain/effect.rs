//! The effect catalog: how a board's results are presented, and which questions it can show.
//! This is the single source of truth; the frontend only maps an effect id to its renderer.

use super::question::QuestionType;
use crate::error::{Error, Result};
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct Effect {
    pub id: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    pub supported_types: &'static [QuestionType],
    /// Questions shown side by side on one projector screen.
    pub max_questions: usize,
}

pub const CATALOG: &[Effect] = &[
    Effect {
        id: "blocks",
        name: "3D perspective field",
        description: "Top answers as tilted 3D blocks; the leader is highlighted and rank changes animate.",
        supported_types: &[QuestionType::OpenText],
        max_questions: 2,
    },
    Effect {
        id: "bars",
        name: "Option bars",
        description: "One horizontal bar per option with live counts and shares.",
        supported_types: &[
            QuestionType::SingleChoice,
            QuestionType::MultipleChoice,
            QuestionType::TrueFalse,
        ],
        max_questions: 2,
    },
];

pub fn find(id: &str) -> Result<&'static Effect> {
    CATALOG
        .iter()
        .find(|effect| effect.id == id)
        .ok_or(Error::Invalid("unknown_effect"))
}

impl Effect {
    /// Checks that a board on this effect can hold questions of these types.
    pub fn accepts(&self, types: &[QuestionType]) -> Result<()> {
        if types.is_empty() {
            return Err(Error::Invalid("questions_required"));
        }
        if types.len() > self.max_questions {
            return Err(Error::Invalid("too_many_questions"));
        }
        if types
            .iter()
            .any(|kind| !self.supported_types.contains(kind))
        {
            return Err(Error::Invalid("question_type_not_supported"));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn catalog_ids_are_unique_and_complete() {
        let ids: HashSet<_> = CATALOG.iter().map(|effect| effect.id).collect();
        assert_eq!(ids.len(), CATALOG.len());
        for effect in CATALOG {
            assert!(!effect.supported_types.is_empty());
            assert!(effect.max_questions > 0);
        }
    }

    #[test]
    fn every_question_type_has_an_effect() {
        for kind in [
            QuestionType::OpenText,
            QuestionType::SingleChoice,
            QuestionType::MultipleChoice,
            QuestionType::TrueFalse,
        ] {
            assert!(
                CATALOG
                    .iter()
                    .any(|effect| effect.supported_types.contains(&kind))
            );
        }
    }

    #[test]
    fn accepts_checks_count_and_types() {
        let blocks = find("blocks").unwrap();
        assert!(blocks.accepts(&[QuestionType::OpenText]).is_ok());
        assert_eq!(
            blocks.accepts(&[]),
            Err(Error::Invalid("questions_required"))
        );
        assert_eq!(
            blocks.accepts(&[QuestionType::OpenText; 3]),
            Err(Error::Invalid("too_many_questions"))
        );
        assert_eq!(
            blocks.accepts(&[QuestionType::SingleChoice]),
            Err(Error::Invalid("question_type_not_supported"))
        );
        assert_eq!(find("nope").err(), Some(Error::Invalid("unknown_effect")));
    }
}
