-- #609: the interim property type "id" (#617) is gone; the composed type replaces it, without a conversion. Its
-- definitions held no values (an ID was made when it was read), so only the definitions go, binned ones too.
DELETE FROM files WHERE type = 'property' AND json_extract(body, '$.field') = 'id';
