CREATE TABLE IF NOT EXISTS portal_dex_changes (
  id uuid PRIMARY KEY,
  product text NOT NULL CHECK (product IN ('spot', 'perps')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  description text NOT NULL CHECK (length(description) BETWEEN 1 AND 2000),
  change_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL
);
CREATE INDEX IF NOT EXISTS portal_dex_changes_product_date ON portal_dex_changes (product, change_date DESC, created_at DESC);
