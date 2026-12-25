// Text review (#538): what was collected, counted by a script over the sources (scratch, not in the repo) and sorted
// into kinds by where a text sits in the code, so the kinds are approximate. The server's answers that a client shows
// as they are (445 from the Worker and the model, 18 from the admin Worker) are counted as errors of that client.
export const COUNTS = {
  "studio": {
    "collected": 3510,
    "byKind": {
      "label": 2266,
      "hint": 395,
      "tooltip": 66,
      "empty": 123,
      "toast": 80,
      "confirm": 101,
      "error": 479
    },
    "reword": 117,
    "remove": 27,
    "places": 162
  },
  "phone": {
    "collected": 1215,
    "byKind": {
      "label": 776,
      "hint": 202,
      "tooltip": 1,
      "empty": 100,
      "toast": 59,
      "confirm": 27,
      "error": 50
    },
    "reword": 42,
    "remove": 6,
    "places": 68
  },
  "admin": {
    "collected": 192,
    "byKind": {
      "label": 122,
      "hint": 31,
      "tooltip": 0,
      "empty": 7,
      "toast": 2,
      "confirm": 11,
      "error": 19
    },
    "reword": 6,
    "remove": 0,
    "places": 6
  },
  "design": {
    "collected": 166,
    "byKind": {
      "label": 146,
      "hint": 12,
      "tooltip": 2,
      "empty": 6,
      "toast": 0,
      "confirm": 0,
      "error": 0
    },
    "reword": 6,
    "remove": 1,
    "places": 7
  }
} as const;
