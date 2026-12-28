# Addendum: the Platform Owner's Registration links page (Lab, 2026-12-24)

Owner approval: 2026-12-24, visual direction and integration on the Lab. Workspace owners and Sales keep the page they have; the Platform Owner's page before this one was removed on 2026-12-26, after final approval.

## What is new

- **Staff note** (up to 120 characters), written when a link is made. It is never changed afterwards, never part of the public page or of a client message, and is kept in `app_private.registration_link_notes`, not on the link: the role that serves the public page can read every column of a link.
- **One read** for the page, `po_registration_links_page`: the links with who made them, who registered and where the approval stands; how many links each filter would leave; the days links were made on; seats (`workspace_client_room`); and today's allowance with the time the next link becomes possible.
- **Making a link**, `po_issue_registration_link`: the existing once-per-request function plus the note, and `daily_limit` said by name. A full workspace stays `workspace_full`.
- **Client messages** (`po_link_messages`, `po_save_link_message`, `po_choose_link_message`, `po_drop_link_message`): up to 20 for each account, on every device. A message is words and the names of details. The browser, the server and the database each refuse anything that looks like an address or its secret half.

## What did not change

- The address exists once, in the answer to the request that made it. LIFTER keeps its hash. No showing again, cancelling, editing or reissuing.
- 24 hours, one registration, 50 links for each account in any 24 hours, payments that add up to the price, seat rules, permissions of every other role, and the public registration page.

## Rules the page keeps

- An answer that never came is "not sure", never "failed": the same request is sent again, so there can only be one link.
- Leaving before the address is copied always asks. Copying a message counts only when the address is in it.
- Nothing says that a link was sent or delivered.
