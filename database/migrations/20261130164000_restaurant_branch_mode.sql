-- BR-B01: preserve all existing branch records, including inactive ones.
-- The migration runner owns the transaction. Do not run separately against production.
ALTER TABLE restaurants
  ADD COLUMN branch_mode varchar(6) NOT NULL DEFAULT 'single',
  ADD CONSTRAINT restaurants_branch_mode_check CHECK (branch_mode IN ('single', 'multi'));

UPDATE restaurants AS r
SET branch_mode = 'multi'
WHERE r.id IN (
  SELECT b.restaurant_id
  FROM branches AS b
  GROUP BY b.restaurant_id
  HAVING count(*) > 1
);

-- Legacy inserts that do not yet specify a mode retain the previous multi-branch capability.
ALTER TABLE restaurants ALTER COLUMN branch_mode SET DEFAULT 'multi';
