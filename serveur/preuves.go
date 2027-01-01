package main

import (
	"encoding/json"
	"os"
)

func decrireBanc(adresse string) error {
	description := struct {
		Adresses []string          `json:"adresses"`
		Tables   map[string]string `json:"tables"`
		Lectures map[string]string `json:"lectures"`
	}{[]string{adresse, adresse}, map[string]string{}, map[string]string{}}
	for cle, preuve := range projet.preuves {
		description.Tables[cle] = preuve.table
		description.Lectures[cle] = preuve.lecture
	}
	return json.NewEncoder(os.Stdout).Encode(description)
}
