<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo/formwerk-logo-dark.svg">
    <img src="assets/logo/formwerk-logo.svg" alt="Formwerk" width="279" height="64">
  </picture>
</h1>

Forms and SMTP for WordPress.

Formwerk sends all email of a WordPress site through a real mailbox, so it arrives in the inbox instead of the spam
folder, and lets you build forms that cannot lose a submission.

| | Status |
| --- | --- |
| SMTP delivery, test email, email log | Available since 0.1.0 |
| Form builder, submissions, spam protection | Available since 0.2.0 |
| Confirmation email, fields side by side, CSV export, retention, WPML | Available since 0.3.0 |
| Updates from within WordPress | Available since 0.4.0 |
| Forms in steps | Available since 0.5.0 |
| Show fields and steps only when earlier answers match | Available since 0.6.0 |
| Access for other roles, copy forms, move forms between sites | Available since 0.7.0 |

## Requirements

- WordPress 6.6 or newer
- PHP 8.1 or newer with the `sodium` and `mbstring` extensions (part of almost every PHP setup)
- A mailbox with SMTP access. Your email provider gives you server name, port, username and password.

## Installation

1. Download `formwerk-<version>.zip` from the [latest release](https://github.com/timheinrichs/formwerk/releases/latest).
   Use this file, not "Source code": only the release ZIP contains the compiled files.
2. In WordPress, open **Plugins → Add New Plugin → Upload Plugin**, choose the ZIP and activate the plugin.
3. Open **Formwerk → Email** in the menu and set up the mail server (see below).

### Updates

From 0.4.0 on, new releases appear under **Dashboard → Updates** and in the plugin list like any other update,
with the changes under **View details**. Automatic updates can be switched on in the plugin list. Versions before
0.4.0 are updated once by uploading the newer ZIP as above; WordPress asks whether to replace the installed version,
and settings are kept.

- **Source.** Only the latest release of this repository on GitHub. Drafts and pre-releases are never offered.
  The header `Update URI` makes sure WordPress never installs a different plugin of the same name from
  WordPress.org over Formwerk.
- **Check.** The ZIP must carry the expected name and come from this repository's release downloads, and its SHA-256
  must match the checksum GitHub publishes with the release. Otherwise the update stops and nothing is changed.
- **What is sent.** WordPress asks GitHub about twice a day (**Check again** under Dashboard → Updates asks at
  once). The request carries no token and no address of your website, only the user agent `Formwerk/<version>`.

## Setting up email delivery

1. **Mail server.** Enter the server name of your provider, for example `smtp.example.com`. Choose the encryption;
   the port follows it (STARTTLS 587, SSL/TLS 465).
2. **Login.** Enter the username and password of the mailbox. The username is often the full email address.
3. **Sender.** Enter the address of the same mailbox and a name recipients will recognise. Mail servers often reject
   other sender addresses or mark them as spam.
4. **Save**, then **send a test email**. The page tells you whether the mail server accepted it. Check the inbox
   and the spam folder of the address you sent it to.

From then on every email of the site goes through this mail server, including email from other plugins such as
contact forms or shops.

"Use this sender for every email" also replaces senders that other plugins set themselves. Switch it on if their
emails are rejected.

Leaving the mail server field empty switches SMTP off. WordPress then sends email through the web server as it does
without the plugin.

### When something goes wrong

- **The test fails.** The message names the likely cause (server not reachable, login refused, encryption, sender
  address) and what to try. "Conversation with the mail server" shows the technical details with passwords and the
  email text hidden; you can copy them for your provider or developer.
- **Emails stop going through the mail server.** If saved settings become unusable, for example because the password
  can no longer be read after the site was moved, Formwerk falls back to the web server and says so: on the settings
  page, as a notice on every admin page, and in the log. Enter the password again and save.
- **A single email fails.** The email log on the settings page lists failed emails with recipient, subject and the
  reason the mail server gave.

## Building a form

1. Open **Formwerk → Forms** and choose **Add form**. Give it a name, for example "Course registration". Visitors do
   not see it; emails show it where `{form}` is used. Choose the **form type**: **Simple** shows all fields on one
   page, **In steps** shows one step at a time with **Next** and **Back**.
2. **Fields.** Add fields with **Add field**. Select a field to change its label, help text and options.
   Move fields by dragging the handle, with the arrow buttons, or with the keyboard (Space, arrow keys, Space).
   **Width** in the field settings sets each field to 100, 50, 33 or 25 % of the form. Fields follow each other in
   rows, and a field that no longer fits starts the next row, so two 50 % fields share a row, and so do a 33 % and
   a 25 % one. In narrow forms every field takes the full width, in medium ones at most two share a row.
   **Preview** shows the form the way visitors see it.
   Field types: one-line text, email address, phone number, web address, several lines of text, dropdown, options,
   checkboxes, consent checkbox, number, date, time of day, hidden field, and heading or note. A **web address**
   without `https://` is completed (`www.example.com` → `https://www.example.com`); addresses with umlauts and ports
work. It does not count against the link limit of the spam protection, and it is left out of the confirmation
email, so the confirmation cannot carry someone else's link. A **hidden field** is not shown
   to visitors; it sends its value with every submission, for example where a visitor came from (see
   [Filling in fields in advance](#filling-in-fields-in-advance)).
   In a form in steps, each step is its own area with a title. Drag fields from one step into another, use the arrow
   buttons (at the edge of a step a field moves into the next one), or choose the **Step** in the field settings.
   Removing a step moves its fields to the step next to it, and **Undo** brings it back. Switching back to **Simple**
   keeps the steps, so nothing is lost when you try both.
3. **Notification.** Enter who receives the submissions. The email text starts with `{all_fields}`, which lists
   every field with its label; keep it, and no answer can be missing from the email. Replies to the email go to the
   address the visitor entered.
4. **Confirmation.** Optionally send the person who filled in the form an email, for example to confirm a
   registration. Choose the email field it goes to; replies reach the first address under **Notification**.
5. **Messages and spam protection.** Change the text on the button and the message shown after sending.
6. **Save form**, then add the block **Formwerk form** to a page, or paste the shortcode `[formwerk id="…"]`.

Saving is blocked while something would break the form: a missing name or recipient, a field without label or
options, a step without a field to fill in, a condition that looks at a field it cannot use, or a placeholder that
matches no field. The message names each point and
takes you to it.

### Forms in steps

Visitors see "Step 1 of 3: About you" and the fields of that step. **Next** asks the server whether the step is
complete, with the same messages as on sending, and stays on the step until it is; nothing is stored yet. **Back**
keeps everything entered. If sending finds a mistake in an earlier step, the form opens that step. Without
JavaScript, all steps appear one below the other and the form is sent as one page.

### Conditions

Every field (also a heading or note) and every step except the first can be shown only under a condition, for
example "Days" only when "Course" is "Advanced". A condition has one or more rules, and either all of them or at
least one must apply. A rule compares an earlier answer: *is*, *is not*, *contains* (for checkboxes: *has chosen*),
*is filled in*, *is empty*, and for numbers, dates and times *greater/after/later* and *less/before/earlier*. Rules only look at fields
that come before, for a step at fields of earlier steps, so conditions never depend on each other in a circle.

A field that a condition hides is never required, and its answer is neither stored nor sent; `{all_fields}` lists only what the
visitor saw. A rule that looks at such a field sees an empty answer. A hidden field (the field type) can be the source of a
rule, but has no condition of its own and always belongs to the first step, so its value is always sent. Steps that a condition hides are skipped; a
step still counts in "Step 2 of 3" while the answers it depends on can change, and visitors hear when one is added
or dropped. Without JavaScript every field is shown with a short sentence that says when it is needed (or required),
and the server applies the same rules when the form is sent. Removing a field that a rule uses leaves the rule in
place, marked: the form cannot be saved until it points at another field, or until **Undo** brings the field back.
A confirmation email whose address field was hidden is not sent, also not later from the submission.

### Routing by answers

In the **Notification** tab, **Routing by answers** sends the notification to other addresses depending on what a
visitor chose, for example to accounts@example.com when "Topic" is "Invoice". Each routing has one or more fixed
email addresses and rules like a condition; a rule may look at any field with an answer, wherever it is in the form.
Every routing whose rules apply gets the email, each address once. The addresses under **Send to** get it only when
no routing applies, so they also catch everything the rules do not cover. A field that a condition hid counts as
empty. A form can have up to 20 routings. Replies to the confirmation email go to the first address that received
the notification.

The submission details show where the notification was last sent (or was meant to go, if sending failed). Sending
it again uses the recipients and routings as they are now.

### Filling in fields in advance

Text, email, phone, web address, number, date, time, dropdown, options and hidden fields can start with a value.
Consent checkboxes cannot: consent has to be given by the visitor. Checkboxes cannot either. The value comes from,
in this order:

1. **The address of the page**, if **Take the value from the page address** is on in the field settings. The
   parameter is the field name: `https://example.com/registration/?course=Advanced` fills the field `course`. This
   is done in the browser, so cached pages never show the values of another visitor; without JavaScript, values
   from the address are not used. Names WordPress reads from addresses itself (`name`, `page`, `s`, `year`, …)
   cannot be used this way; the builder says so, and the shortcode and block still work for these fields.
2. **The shortcode or the block** on this page: `[formwerk id="12" course="Advanced" source="flyer"]`, or the panel
   **Fill in advance** in the block settings. The same form can start differently on different pages.
3. **The default value** in the field settings.

For dropdowns and options the value must be one of the options exactly; other values are ignored, like values that
do not fit the field, and the field keeps the value it would otherwise start with. Visitors can change every value they see. A hidden field's value can be changed by anyone
who edits the page in their browser: treat it as a hint, not as proof. After an attempt without JavaScript the form
shows what the visitor entered, not the values given in advance.

### Placeholders

| Placeholder | Becomes |
| --- | --- |
| `{all_fields}` | Every field with its label and answer |
| `{field:name}` | The answer to one field; the builder shows the exact name for each field |
| `{form}` | Name of the form |
| `{page}` | Address of the page the form was sent from |
| `{date}` | Date and time the submission arrived |
| `{site}` | Name of the website |

Field names are created from the label and never change once the form is saved, so placeholders keep working when
you rename or reorder fields.

### What visitors get

- A form in the look of your theme. Under **Formwerk → Forms → Look of the forms** you can switch to Formwerk's own,
  complete design instead.
- Errors next to each field and a summary at the top that links to them, for screen readers and keyboard users too.
- The form works without JavaScript; with JavaScript it is sent without reloading the page.

### Submissions

Every submission is stored before its emails are sent. **Formwerk → Submissions** lists them by form, shows each one
in full, and marks those whose notification or confirmation did not go out. You can send either again from there. If
emails fail, a notice on the Formwerk pages and a number next to **Submissions** say so.

- **CSV export.** Filter the list by a form and choose **Export CSV**. The file has one column per field, including
  fields that only older submissions have. Cells that a spreadsheet would read as a formula start with `'`.
- **Keeping submissions.** Below the list you set after how many days submissions are deleted automatically
  (default 180, `0` keeps them). Sites that update from 0.2 start with `0`, so nothing is deleted without asking;
  a notice points to the setting.

### Copying and moving forms

In the form list, **Duplicate** saves a copy under a new name. **Export** downloads a form as a JSON file, and
**Import form** creates a new form from such a file, for example to move a form from a staging site to the live
site. An import never replaces an existing form and is checked like saving in the builder. Check who receives the
notification afterwards: the addresses come from the other site. Until you save the imported form, the builder shows
this reminder above the tabs and marks the **Notification** tab. Translations made with WPML are not part of the file.

From eight forms on, a search field above the list finds a form by name or ID.

### Access for other roles

Administrators can always do everything. Under **Formwerk → Access** they choose which other roles may build forms
and which may manage submissions. Only roles that can write posts are offered, so subscribers and customers never see
submissions. Email settings, the look of the forms, the retention period and the access page stay with
administrators; on a multisite network, with network administrators.

People who build forms but are not administrators can only send notifications to the addresses listed under
**Allowed recipients** on the same page (a whole domain as `@example.com`), and to the site's administration address.
So they cannot send submissions to themselves. This also applies to every routing. A list of addresses that a form
already has may stay as it is, under **Send to** or in a routing; changing it, or moving an address into another
list, needs allowed addresses.

### Confirmation email

The confirmation goes to an address anyone can type in, in the name of your website. So Formwerk sends it as plain
text, leaves out web address fields, and does not send it when other entries contain a web address, or when two confirmations already went to the
same address or twenty from the same form in the last hour. The submission is stored either way and the list says
why no confirmation went out; you can still send it by hand. Change the limits with `formwerk_confirmation_limits`.

### Multilingual sites (WPML)

With WPML and String Translation, every form appears as a package "Formwerk – <name>" under **WPML → String
Translation**: name, labels, help texts, examples, options, button, success message and the confirmation. Forms show
up there after their next save, or all at once the first time String Translation runs. Visitors see the form in the
language of the page and get their confirmation in it; the notification to you stays in the default language, and
options are stored in their original wording.

### Spam protection

There is no captcha. Formwerk rejects submissions that arrive within three seconds of loading the page, fill in a
hidden field, or contain more links than you allow, and it limits how many messages come from one connection
(10 per 10 minutes; for IPv6 one /64 network) and per form (60 per 10 minutes). Visitors who are rejected see why and keep their entries.

Behind a proxy or CDN every visitor may share one address. Return the visitor's real address with the filter
`formwerk_client_address`; the limits can be changed with `formwerk_rate_limits`.

## Configuration in wp-config.php

Every setting can be fixed with a constant. A constant wins over the backend, and its field is shown there as locked.
This keeps the password out of the database and lets you manage several sites the same way.

| Constant | Value |
| --- | --- |
| `FORMWERK_SMTP_HOST` | Server name, IPv4 address, or IPv6 address |
| `FORMWERK_SMTP_PORT` | Port, for example `587` |
| `FORMWERK_SMTP_ENCRYPTION` | `tls` (STARTTLS), `ssl` (SSL/TLS) or `none` |
| `FORMWERK_SMTP_AUTH` | `true` if the server requires a login |
| `FORMWERK_SMTP_USER` | Username of the mailbox |
| `FORMWERK_SMTP_PASSWORD` | Password of the mailbox |
| `FORMWERK_SMTP_FROM_EMAIL` | Sender address |
| `FORMWERK_SMTP_FROM_NAME` | Sender name |
| `FORMWERK_SMTP_FORCE_FROM` | `true` to use the sender for every email |

```php
define( 'FORMWERK_SMTP_HOST', 'smtp.example.com' );
define( 'FORMWERK_SMTP_PORT', 587 );
define( 'FORMWERK_SMTP_ENCRYPTION', 'tls' );
define( 'FORMWERK_SMTP_AUTH', true );
define( 'FORMWERK_SMTP_USER', 'mailbox@example.com' );
define( 'FORMWERK_SMTP_PASSWORD', '…' );
```

## Data and privacy

- **Password.** Stored encrypted in the database. The key is derived from the security keys in `wp-config.php`, so
  a database dump alone does not reveal it. The password is never sent back to the browser.
- **Submissions.** All answers, the form's name, the page address, the language and the addresses the notification
  was last sent to are stored in the table `{prefix}formwerk_submissions` until the retention period ends or you delete
  them. Deleting a form keeps its submissions. Connection and confirmation addresses are not stored for the limits; they are counted as salted
  hashes for at most an hour. Submissions take part in the WordPress tools "Export Personal Data" and "Erase
  Personal Data" (found by the address in an email field), and Formwerk suggests a paragraph for the privacy policy.
- **Email log.** Keeps failed emails and test results: time, recipient addresses, subject and error message. At most
  50 entries, for at most 30 days. The log takes part in the WordPress tool "Erase Personal Data", and it can be
  cleared on the settings page.
- **Who can change the settings.** Administrators. On a multisite network only network administrators, because the
  mail settings also decide where password reset emails go.
- **Uninstalling.** Deleting the plugin removes its settings, the log, all forms and all submissions, on every site
  of a network.

## Languages

English and German (`de_DE`). Translations live in `languages/`.

## Development

```bash
composer install
npm install
npm run build
```

| Task | Command |
| --- | --- |
| PHP unit tests | `composer test` |
| PHP coding standards | `composer lint` (`composer lint:fix` to autofix) |
| Build / watch assets | `npm run build` / `npm start` |
| Lint JS / CSS | `npm run lint:js` / `npm run lint:css` |
| Build the release ZIP locally | `bash bin/build-zip.sh` (writes the ZIP and the requirements file to `dist/`) |
| Render icons and banners | `bash bin/brand-images.sh` (needs Google Chrome; sources in `assets/brand/icon.svg`, `assets/src/brand/banner.svg`) |

To try the plugin, mount or symlink this folder into `wp-content/plugins/formwerk` of a local WordPress install.
A local mail catcher such as [Mailpit](https://mailpit.axllent.org/) is handy as the SMTP server.

Layout: `formwerk.php` boots the plugin, PHP classes live in `src/` (namespace `Formwerk\`, PSR-4), the admin
screens, the block and the form script in `assets/src/` (compiled to `build/`), unit tests in `tests/Unit/`.

### Releasing

1. Set the new version in `formwerk.php`, `src/Plugin.php` and `package.json`. A unit test fails if they differ.
2. Commit, then tag the commit on `main` as `v<version>` and push the tag.
3. The release workflow runs the tests, builds the ZIP and `formwerk-<version>.json` (minimum WordPress and PHP
   versions, read from the plugin header) and attaches both to a new GitHub release. It refuses a tag that does not
   match the plugin version. Sites with Formwerk 0.4.0 or newer then see the update.
4. Do not publish releases as pre-release or rename the ZIP: the updater ignores them.

## License

GPL-2.0-or-later, see `LICENSE`.
