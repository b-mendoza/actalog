//go:build stepafault

package main

import bolt "go.etcd.io/bbolt"

func registerLibraryFault(gate *faultGate) {
	bolt.StepAFault = func(stage string) {
		if err := gate.hit(stage); err != nil {
			panic("injected barrier closed")
		}
	}
}
