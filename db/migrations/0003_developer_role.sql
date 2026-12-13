-- 0003_developer_role: super administrator for the software developers, above Administrator (office staff).
-- Only a Developer (or the server command line) grants or removes Admin and Developer, or changes their accounts.
INSERT INTO role (code, name, privileged, description) VALUES
  ('developer', 'Developer', true, 'Super administrator for the software team: every account, role and dashboard; cannot grant roles to self.');

UPDATE role SET description = 'Office staff controls: manages Customer, Member, Freelancer and staff accounts; cannot change Admin or Developer accounts or grant those roles; cannot grant roles to self.'
 WHERE code = 'admin';
