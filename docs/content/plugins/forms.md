# Plinth Forms

Use **Plinth Forms** for a contact form, a questionnaire with follow-up questions or a guide that recommends a next step. Each block has its own questions and results. You can save responses on this site or let visitors explore the guide entirely in their browser.

This [included plugin](../developers/extensions.md#included-plugins) requires a source checkout if you use v0.1.1.

## Set up a form

1. As an administrator, open **Plugins** and activate **Plinth Forms** for the draft.
2. In the visual editor, open a public page, choose **Insert**, search for **Plinth Forms** and add it to a section. Select the block and open **Content**.
3. Give the form a distinct title. In **Introduction**, explain who will read the answers and what happens next. Set **Save responses in the inbox** to match that promise. Saving is on by default.
4. Expand each question to edit its label, answer type and required setting. Add, move or remove rows as needed. Keep question labels unique. For **Choose one** or **Choose several**, put each choice on a separate line.
5. Set a **Default result** and optionally change the finish button text. Open **Preview** and test each path on desktop and mobile. Both preview modes let you finish without sending answers.
6. Publish the **site** to release the activation and form together. Changes made later in the draft stay separate from the published questions.

To reuse a form on several pages, select it and choose **Patterns → Save selection**. Use [synced instances](../design/patterns.md#reuse-a-section) for shared changes or insert copies to customize each form independently.

## Make a contact form

Remove the sample result and second question, then change the first question to **Name** with answer type **Short text**. Add **Email** and **Message** questions using the matching types. Leave both condition fields blank to show these to everyone. Turn off **Required** on fields visitors may skip.

Keep inbox saving on. A suitable default result is “We received your message.” The plugin stores responses locally. An email question checks the address format only. It sends no confirmation to the visitor.

## Guide visitors to a result

Try the starter questions before editing them. Choosing **In person** reveals **Preferred time**. Switching to **Online** clears that answer and skips the question.

- On a follow-up, enter the exact label of a preceding choice question in **Show only for earlier question** and one of its choices in **Selected choice**. For **Choose several**, the answer matches if it includes that choice.
- Under **Results, first match wins**, match a question and choice to a result message. Put more specific results first. A hidden question cannot select a result. If nothing matches, visitors see **Default result**.
- Turn on **One question at a time** for a guided flow with **Back** and **Next**. Turn off **Save responses in the inbox** for a browser-only guide. Visitors can start again after seeing the result.

Update references when you rename a question or choice. The editor lets you save unfinished work and points out broken references before publication. All choices and result messages are part of the page sent to the browser. Keep private information out of the form design.

## Review and remove responses

Open **Plugins → Responses** beside **Plinth Forms** as an administrator. Each response includes the time, form title, page title, visible answers and result. Select individual responses and choose **Delete selected** to remove them permanently from the inbox.

All Plinth Forms blocks on the site share **100 response slots**. When full, the inbox rejects new submissions and retains the existing ones. Review it regularly and delete responses you no longer need. Deactivate the plugin and publish the site to stop collection across the site. Existing responses remain available for review.

Request only information you need. Put a link to the site's [privacy policy](../admin/privacy.md) beside the form and explain your retention period. Review form responses separately for privacy requests. The privacy tool does not search the inbox, and database [backups](../operations/backup.md) can retain earlier responses.

## Email the owner

On a hosted primary site with [transactional mail](../admin/mail.md#operator-setup) configured, an administrator can turn on **Settings → General → Email notifications → Email the owner when Plinth Forms receives a response**. Activate Plinth Forms in the draft first. Save changes and publish the site. Leave the switch off to use the inbox alone.

The notice goes to the owner's saved account address and links to the inbox behind sign-in. It omits the form title, questions and answers. Visitors cannot choose the recipient. Preview, browser-only guides and rejected submissions trigger no email.

Plinth saves a response before attempting delivery. All forms share one notification attempt per five minutes per running process. Further responses still appear in the inbox, even when delivery fails. Check the inbox regularly to keep space available.

## Limits

- Use 1–20 questions, up to 20 choices per question and up to 20 result rules. Form titles and question labels allow 100 characters, choices 180 and result messages 1,000.
- Short text allows 200 characters, email 254 and a message 4,000. A complete submission must fit in 16 KiB of JSON. Large answers or many selections can reach this limit before individual fields do.
- Visitors need JavaScript. Collection uses the current published form on a public entry or its applicable page template. Draft, scheduled, private, password-protected and hidden forms cannot receive responses until public.
- The site checks the request origin, visible questions, required answers and allowed choices. All form plugins share a limit of ten attempts per IP address and 120 attempts per site each minute.
