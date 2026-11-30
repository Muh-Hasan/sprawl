-- Attachments are served from the app's local server now (/files/...), not a custom scheme.
UPDATE `notes` SET `body_json` = replace(`body_json`, 'sprawl-file://attachment/', '/files/attachment/') WHERE `body_json` LIKE '%sprawl-file://attachment/%';
