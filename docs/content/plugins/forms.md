# Plinth Forms

Use **Plinth Forms** for a contact form, a questionnaire with follow-up questions or a guide that recommends a next step. Each block has its own questions and results. You can save responses on this site or let visitors explore the guide entirely in their browser.

This [included plugin](../developers/extensions.md#included-plugins) ships with Plinth v0.2.0 and later. It starts off.

## Set up a form

1. As an administrator, open **Plugins** and activate **Plinth Forms** for the draft. In v0.2.2 and later, choose **Configure Plinth Forms**. Under **Contact instructions when the inbox is full**, enter a public alternative such as “Call the shop on 01632 960123.” Choose **Save settings**. These instructions apply to all forms on the site.
2. In the visual editor, open a public page, choose **Insert**, search for **Plinth Forms** and add it to a section. Select the block and open **Content**.
3. Give the form a distinct title. In **Introduction**, explain who will read the answers and what happens next. Set **Save responses in the inbox** to match that promise. Saving is on by default.
4. Expand each question to edit its label, answer type and required setting. Add, move or remove rows as needed. Keep question labels unique. For **Choose one** or **Choose several**, put each choice on a separate line.
5. Set a **Default result** and optionally change the finish button text. Open **Preview** and test each path on desktop and mobile. Both preview modes let you finish without sending answers.
6. Publish the **site** to release the activation and form together. Changes made later in the draft stay separate from the published questions.

To reuse a form on several pages, select it and choose **Patterns → Save selection**. Use [synced instances](../design/patterns.md#reuse-a-section) for shared changes or insert copies to customize each form independently.

## Make a contact form

Remove the sample result and second question, then change the first question to **Name** with answer type **Short text**. Add **Email** and **Message** questions using the matching types. Leave **Show only for earlier question** set to **Always show** to show these to everyone. Turn off **Required** on fields visitors may skip.

Keep inbox saving on. A suitable default result is “We received your message.” The plugin stores responses locally. An email question checks the address format only. It sends no confirmation to the visitor.

## Guide visitors to a result

Try the starter questions before editing them. Choosing **In person** reveals **Preferred time**. Switching to **Online** clears that answer and skips the question.

- On a follow-up, select a preceding choice question in **Show only for earlier question**, then pick an answer in **Selected choice**. For **Choose several**, the answer matches if it includes that choice. Selecting **Always show** clears the condition.
- Under **Results, first match wins**, select **Question to match** and **Selected choice**, then write the result message. You can match any choice question on the form. Put more specific results first. A hidden question cannot select a result. If nothing matches, visitors see **Default result**.
- Turn on **One question at a time** for a guided flow with **Back** and **Next**. Turn off **Save responses in the inbox** for a browser-only guide. Visitors can start again after seeing the result.

After you rename, move or remove a question or edit its choices, check both **Questions** and **Results**. A broken condition opens in the inspector with the old value marked **(unavailable)**. Select a valid question, then check the answer. If a follow-up needs a question farther down the form, move that question above it first. You can save the draft while you work. Publication stays blocked until you fix every condition. Try [repairing the bakery form](../tutorials/morrow.md#repair-the-bakery-form).

All choices and result messages are part of the page sent to the browser. Keep private information out of the form design.

## Protect the inbox

Select a Plinth Forms block and open **Content → Spam protection**. This setting appears when **Save responses in the inbox** is on. Each form can use a different option. The [bakery workshop](../tutorials/morrow.md#protect-the-bakery-form) shows the setup and a failed check followed by a successful retry.

**Local checks and honeypot** is the default, including for existing forms. Leave it selected to avoid third-party verification. Plinth limits attempts, validates the answers and rejects submissions that fill a hidden field. These checks stay in place if you add a provider. No single check catches every unwanted submission.

### Add an external check

1. Choose one provider and register the exact hostname visitors use. For Google, choose a **reCAPTCHA v2 checkbox** key pair compatible with the [verification endpoint](https://developers.google.com/recaptcha/docs/verify). Score-based v3 and Enterprise assessments use different flows.
2. Ask the operator to put both values in the [hosting environment](../operations/hosting.md). The site key goes to the browser. The secret belongs only on the server. Keep credentials out of the editor, theme, project files and source control. Restart Plinth after changing the values.
3. Choose the matching **Spam protection** option. Explain the check beside the form and provide an alternative contact method. Review the provider's accessibility, privacy and disclosure requirements before publishing.
4. Save and publish the site. Plinth checks for a configured key pair at publication. Only a test on the published hostname can confirm a working provider account.

| Option and provider instructions | Site key variable | Secret variable |
| --- | --- | --- |
| [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/) | `PLINTH_TURNSTILE_SITE_KEY` | `PLINTH_TURNSTILE_SECRET` |
| [Google reCAPTCHA v2](https://developers.google.com/recaptcha/docs/display) | `PLINTH_RECAPTCHA_SITE_KEY` | `PLINTH_RECAPTCHA_SECRET` |
| [hCaptcha](https://docs.hcaptcha.com/) | `PLINTH_HCAPTCHA_SITE_KEY` | `PLINTH_HCAPTCHA_SECRET` |

### Test the form

- **Preview** lets you try the questions and result without loading a widget or saving an answer. A browser-only guide also skips verification.
- On the **published page**, the provider's script loads only when the visitor chooses **Load** beside its name. For a guided form, this appears on the final step. Complete the check and send one sample. Verify it in **Plugins → Responses**, then remove the sample.
- The visitor's browser connects directly to that provider. Check what it receives and stores. Include relevant details in the [privacy policy](../admin/privacy.md) and [service list](../admin/consent.md#describe-each-service). Forms loads its own widget independently of Tag Manager. Listing a service in the banner does not gate the widget. Choose local checks if an external request would be inappropriate.
- Plinth verifies the token on the server and checks the hostname. For [Turnstile](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/), it also checks the action `plinth_forms`. The verification request omits answers and the visitor's IP address. The inbox and email never include the token.

If an answer needs correction, the form takes visitors to that field. If sending fails, keyboard focus moves to the message and the answers stay in the open form. If a check expires or fails, complete a fresh check before trying again.

A provider outage, invalid response or missing key prevents saving and sending a notification. Check both keys, the allowed hostname, outbound HTTPS and any Content Security Policy. To return to local checks, change the form and publish before removing the keys from the host.

## Review and remove responses

Open **Plugins → Responses** beside **Plinth Forms** as an administrator. All Plinth Forms blocks on the site share **100 response slots**. Each response includes the time, form title, page title, visible answers and result.

In v0.2.2 and later, check the shared count when you open the inbox. From 90 responses, the administrator **Dashboard** links to the inbox with a warning. At 100, visitors see that their response was not saved, followed by your published contact instructions or a suggestion to try later. Their answers stay in the open form.

1. Choose **Export responses (JSON)** to download all responses currently in the inbox, including any received since you opened it. Only administrators can download the file. Store it privately and check it before deleting anything.
2. Open the file in a text editor. Each record contains its ID, the submission time in UTC and the saved answers as ordered pairs of labels and values. Multiple selections appear together as one comma-separated value.
3. Select only the responses you no longer need and choose **Delete selected** to remove them permanently. Each deletion frees one slot immediately. Exporting alone leaves the inbox unchanged.

Deactivate the plugin and publish the site to stop collection across the site. Existing responses remain available for review.

Request only information you need. Put a link to the site's [privacy policy](../admin/privacy.md) beside the form and explain your retention period. Review form responses separately for privacy requests. For verified requests, a possible email match shows the plugin, response number and date. Find that number in the inbox and check ownership separately. A mention in an answer is insufficient to include it in an automatic export or erasure. Database [backups](../operations/backup.md) can retain earlier responses.

To review older submissions together, use [Tools → Storage and retention](../operations/limits.md#storage-and-retention). The date applies to **every plugin inbox**. Check the plugin names and response numbers before confirming. Leave the days field blank to keep every response.

## Email the owner

On a hosted primary site with [transactional mail](../admin/mail.md#operator-setup) configured, an administrator can turn on **Settings → General → Email notifications → Email the owner when Plinth Forms receives a response**. Activate Plinth Forms in the draft first. Save changes and publish the site. Leave the switch off to use the inbox alone.

The notice goes to the owner's saved account address and links to the inbox behind sign-in. It omits the form title, questions and answers. Visitors cannot choose the recipient. Preview, browser-only guides and rejected submissions trigger no email.

Plinth saves a response before attempting delivery. All blocks share one ordinary notice per five minutes per running process. In v0.2.2 and later, a response that brings the count to 90 or more triggers **Plinth Forms inbox capacity warning** instead. This warning has its own five-minute limit, so a recent ordinary notice cannot suppress it. Check the inbox regularly, even when delivery fails.

## Limits

- Use 1–20 questions, up to 20 choices per question and up to 20 result rules. Form titles and question labels allow 100 characters, choices 180 and result messages 1,000.
- Short text allows 200 characters, email 254 and a message 4,000. The submission excluding the verification token must fit in 16 KiB of JSON. The full request including the token is limited to 32 KiB. Large answers or many selections can reach this limit before individual fields do.
- Visitors need JavaScript. Collection uses the current published form on a public entry or its applicable page template. Draft, scheduled, private, password-protected and hidden forms cannot receive responses until public.
- The site checks the origin, visible questions, required answers and allowed choices. All form plugins share ten attempts per [source network](../operations/hosting.md#visitor-addresses-behind-a-proxy) and 120 per site each minute. From v0.6.0 the last 24 are reserved for new sources. A source is an IPv4 address or an IPv6 /64. Without a configured trusted proxy, people visiting through the same proxy share its allowance.
- With **Local checks and honeypot**, Plinth Forms also accepts up to ten answers from a source in ten minutes across all forms. Once 90 of the 100 spaces are occupied, only one further response from that source can be accepted at high occupancy in the same ten minutes. The extra rules apply to local collection. Successfully verified submissions still use the minute limits and the same inbox capacity.
- A refusal leaves the visitor’s answers in the form. Follow the wait time shown. At high occupancy, the visitor also sees the alternative contact you supplied. A full inbox accepts no new answers. Plinth never evicts an existing response to make room. The short-lived network counters stay in memory and reset on restart. They are absent from responses and exports.
