package main

import (
	"fmt"

	bolt "go.etcd.io/bbolt"
)

// The spool probe uses the same store and serialized owner. Its fixture is a
// bounded transactional batch, not an implementation of production admission.
func proofSpoolFill(db *bolt.DB, count int, bytes int) (proofReply, error) {
	err := db.Update(func(tx *bolt.Tx) error { return fillSpool(tx, count, bytes) })
	return proofReply{Phase: "spooled", Count: count, Bytes: count * bytes}, err
}

func fillSpool(tx *bolt.Tx, count int, size int) error {
	bucket, err := tx.CreateBucketIfNotExists([]byte("spool"))
	if err != nil {
		return err
	}
	payload := make([]byte, size)
	for index := range count {
		if err := bucket.Put(fmt.Appendf(nil, "spool-%08d", index), payload); err != nil {
			return err
		}
	}
	return nil
}

func proofSpoolReplay(db *bolt.DB) (proofReply, error) {
	reply := proofReply{Phase: "replayed"}
	err := db.Update(func(tx *bolt.Tx) error { return replaySpool(tx, &reply) })
	return reply, err
}

func replaySpool(tx *bolt.Tx, reply *proofReply) error {
	spool := tx.Bucket([]byte("spool"))
	if spool == nil {
		return nil
	}
	records, err := tx.CreateBucketIfNotExists([]byte("events"))
	if err != nil {
		return err
	}
	err = spool.ForEach(func(key []byte, value []byte) error {
		reply.Count++
		reply.Bytes += len(value)
		return records.Put(key, value)
	})
	if err != nil {
		return err
	}
	return tx.DeleteBucket([]byte("spool"))
}

func recoverProofSpool(db *bolt.DB) error {
	pending := false
	err := db.View(func(tx *bolt.Tx) error { pending = tx.Bucket([]byte("spool")) != nil; return nil })
	if err != nil {
		return err
	}
	if !pending {
		return nil
	}
	_, err = proofSpoolReplay(db)
	return err
}
