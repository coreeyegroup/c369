-- 0019_brand_linkup369: the business is now called LinkUp369 (owner, 25 Dec 2026: "we finalised the company name and
-- domain, linkup369.com"; DEC-35).
-- Why: the business name and texts saved in Website settings are data, so changing the code's standard texts alone
--      would leave the old name on the live site and in emails.
-- Changes only the exact old name inside saved Website settings (names, texts, photo credits). Web and email addresses
-- are written in lower case and stay as saved.
-- Must never: touch legal_name (the registered company name is the owner's to enter), published or drafted legal pages
-- (each version was approved by a person; a new version goes through the same approval), accepted agreements, sent
-- emails, issued documents or the audit log.
-- No table changes: 0.24.0 runs unchanged on this data and simply shows the new name.
UPDATE site_setting
   SET value = replace(value::text, 'Connect369', 'LinkUp369')::jsonb, updated_at = now()
 WHERE key <> 'legal_name' AND value::text LIKE '%Connect369%';
