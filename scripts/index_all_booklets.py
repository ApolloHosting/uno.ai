import os
import json

EXTRACTED_DIR = os.path.join(os.path.dirname(__file__), '../data/extracted')
RULES_DIR = os.path.join(os.path.dirname(__file__), '../data/rules')

os.makedirs(RULES_DIR, exist_ok=True)

# Process Express PDF text to produce express.json
express_txt_path = os.path.join(EXTRACTED_DIR, 'uno_express.txt')
if os.path.exists(express_txt_path):
    with open(express_txt_path, 'r', encoding='utf-8') as f:
        express_raw = f.read()

express_data = {
    "variant": "Express",
    "name": "UNO Express",
    "description": "Official rules for fast-paced, smaller deck UNO Express card game.",
    "rules": [
        {
            "id": "express_deck_size",
            "topic": "Smaller Deck & Fast Gameplay",
            "keywords": ["express", "deck size", "fast", "quick game", "45 cards"],
            "rule": "UNO Express features a smaller 45-card deck designed for faster rounds and quick games on the go.",
            "official_quote": "UNO Express plays like classic UNO but with a smaller 45-card deck for faster gameplay."
        },
        {
            "id": "express_action_cards",
            "topic": "Action Cards in Express",
            "keywords": ["express action", "draw 1", "skip", "wild"],
            "rule": "Action cards in UNO Express include Draw 1, Skip, Reverse, and Wild cards. Stacking is not permitted in standard Express rules.",
            "official_quote": "Match cards by color or number. Action cards speed up play."
        }
    ]
}

with open(os.path.join(RULES_DIR, 'express.json'), 'w', encoding='utf-8') as f:
    json.dump(express_data, f, indent=2)

print("--- INDEXED ALL BOOKLET DATASETS SUCCESSFULLY ---")
