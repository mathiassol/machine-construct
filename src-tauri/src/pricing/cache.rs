use std::collections::HashMap;
use std::time::{Duration, Instant};

/// Small TTL cache; time is passed in so behaviour is deterministic in tests.
pub struct TtlCache<V: Clone> {
    ttl: Duration,
    max_entries: usize,
    entries: HashMap<String, (Instant, V)>,
}

impl<V: Clone> TtlCache<V> {
    pub fn new(ttl: Duration) -> Self {
        Self { ttl, max_entries: 512, entries: HashMap::new() }
    }

    pub fn get(&self, key: &str, now: Instant) -> Option<V> {
        self.entries
            .get(key)
            .filter(|(at, _)| now.duration_since(*at) <= self.ttl)
            .map(|(_, v)| v.clone())
    }

    pub fn insert(&mut self, key: String, value: V, now: Instant) {
        if self.entries.len() >= self.max_entries {
            let ttl = self.ttl;
            self.entries.retain(|_, (at, _)| now.duration_since(*at) <= ttl);
            if self.entries.len() >= self.max_entries {
                let oldest = self.entries.iter().min_by_key(|(_, (at, _))| *at).map(|(k, _)| k.clone());
                if let Some(k) = oldest {
                    self.entries.remove(&k);
                }
            }
        }
        self.entries.insert(key, (now, value));
    }
}
