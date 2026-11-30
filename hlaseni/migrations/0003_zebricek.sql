-- žebříček miniher (functions/api/zebricek.js)
CREATE TABLE IF NOT EXISTS zebricek (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created TEXT NOT NULL DEFAULT (datetime('now')),
  hra TEXT NOT NULL,            -- id tabulky (hra, příp. hra-loď)
  jmeno TEXT NOT NULL,
  skore REAL NOT NULL,
  dev TEXT                      -- hash IP na hodinu kvůli limitu, pak NULL
);
CREATE INDEX IF NOT EXISTS zebricek_hra ON zebricek(hra, jmeno);
CREATE INDEX IF NOT EXISTS zebricek_dev ON zebricek(dev, created);
