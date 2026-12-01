-- Intesa Sanpaolo Bank și TBI Credit intră în catalogul de bănci (cerut de Alex, 1 dec 2026).
-- Comision implicit 0 și fără prag, ca la celelalte, până le setează Super Admin în /admin/setari.
-- Nu depinde de cod: rulează oricând. Idempotent.
INSERT INTO dbo.Banks (Name, CommissionPercent, Active, SortOrder)
SELECT v.Name, 0, 1, (SELECT ISNULL(MAX(SortOrder), 0) FROM dbo.Banks) + v.Ord
FROM (VALUES (N'Intesa Sanpaolo Bank', 1), (N'TBI Credit', 2)) AS v (Name, Ord)
WHERE NOT EXISTS (SELECT 1 FROM dbo.Banks b WHERE b.Name = v.Name);
SELECT Id, Name, Active, SortOrder FROM dbo.Banks WHERE Name IN (N'Intesa Sanpaolo Bank', N'TBI Credit');
