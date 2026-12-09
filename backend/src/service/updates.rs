//! In-process change notifications. Subscribers get a version counter that bumps on every
//! change; they re-read the data themselves, so a burst of changes coalesces naturally.

use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};
use tokio::sync::watch;

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum Topic {
    Event(String),
    Board(String),
}

#[derive(Clone, Default)]
pub struct Updates(Arc<Mutex<HashMap<Topic, watch::Sender<u64>>>>);

impl Updates {
    pub fn subscribe(&self, topic: Topic) -> watch::Receiver<u64> {
        self.0
            .lock()
            .expect("updates lock")
            .entry(topic)
            .or_insert_with(|| watch::channel(0).0)
            .subscribe()
    }

    pub fn publish(&self, topic: &Topic) {
        let mut topics = self.0.lock().expect("updates lock");
        if let Some(sender) = topics.get(topic) {
            if sender.receiver_count() == 0 {
                topics.remove(topic);
            } else {
                sender.send_modify(|version| *version += 1);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn publish_reaches_only_the_topic() {
        let updates = Updates::default();
        let mut board = updates.subscribe(Topic::Board("b".into()));
        let mut event = updates.subscribe(Topic::Event("e".into()));
        updates.publish(&Topic::Board("b".into()));
        assert!(board.has_changed().unwrap());
        assert!(!event.has_changed().unwrap());
        board.mark_unchanged();
        event.mark_unchanged();
    }

    #[test]
    fn abandoned_topics_are_dropped() {
        let updates = Updates::default();
        drop(updates.subscribe(Topic::Board("b".into())));
        updates.publish(&Topic::Board("b".into()));
        assert!(updates.0.lock().unwrap().is_empty());
    }
}
