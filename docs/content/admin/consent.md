# Cookie consent and Tag Manager

Use **Settings → Privacy → Cookie consent** to describe the services on your site and let visitors choose which optional purposes to allow. The popup and the [Cookie details block](../editor/blocks.md#cookie-details) draw from the same list. This feature and the separate [local page counter](page-counts.md) both start off.

Follow the [Low Signal video workshop](../tutorials/low-signal.md#give-festival-visitors-a-choice) to add a custom service, inspect its details on the policy page and withdraw a choice.

## Try it without sending anything to Google

1. As an administrator, choose **Basic**. Leave **GTM container ID** empty. Open **Banner and categories**. Edit **Banner heading** and **Banner notice** in your visitors' language. Say what you want to do and who receives information.
2. Review **Necessary** and **Analytics**. Only Necessary is always on. Use **Category template** to add a Google consent type or a **Custom category**. For a purpose such as session replay, choose **Add category**, enter a name and description, and check the suggested key, for example `session_replay`.
3. Open a category and choose **Add service** for each provider. Give its name and explain the purpose, provider and data used. Fill in cookies or other storage, the retention period and an HTTPS privacy link where applicable. Use the actual settings and behaviour for this site.
4. **Save changes**. Open or create your [privacy policy page](privacy.md#choose-a-policy-page). In the builder add **Insert → Site → Cookie details** beneath your own policy text. Mark it ready and public. Check the selected policy page under **Settings → Privacy**.
5. Choose **Dashboard → Publish site** as an administrator. Publishing just one page leaves the live settings alone. Try the published page in a fresh browser profile. You can test the controls without a Google account.

With services listed, choose **Services and choices**, then expand a provider list to read the details. Without services the button reads **Customise**. **Reject all** and **Accept all** are equally prominent. Optional purposes start unticked. **Save choices** applies only the selected purposes. **Cookie settings** always lets visitors reconsider. Closing the dialog without saving discards edits.

On a fresh visit, press **Tab** to reveal **Skip to content**, then **Tab** again to reach the banner. Visitors can continue through the page without making a choice. Try this on a narrow screen and check that each focused link stays visible above the banner, including links in the footer.

## Describe each service

Plinth cannot see inside your Tag Manager container. Audit active tags, embeds and scripts with whoever maintains them. For example, a client might use Meta Pixel for campaign measurement and Hotjar or Microsoft Clarity to review interactions. Decide which purposes apply to each installation. A provider name alone cannot tell your visitor which events are sent, whether page contents are captured or how long records are retained.

Use a separate category when visitors should be able to choose independently. For a tool used for several purposes, list it under each relevant purpose and require all applicable permissions before the tag runs. A service row describes a tool. It neither installs the tool nor authorizes it to run.

- The list allows **24 categories including Necessary** and **80 services in total**. Category names, descriptions and service details are editable. You can remove optional categories and services. The Necessary key stays fixed.
- Give each category a unique key of up to 40 lowercase letters, digits and underscores, starting with a letter. The keys `necessary`, `constructor` and `prototype` are reserved. Changing a key also requires updating the associated tag rules.
- Include storage other than cookies, such as browser local storage. Check any information sent even when a tag writes no cookies. Explain the separate [local page counts](page-counts.md) if enabled.

For a UK site, review the [ICO's guidance on explaining third parties, giving choices and handling withdrawal](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/how-do-we-manage-consent-in-practice/). Check your audience, legal basis, processor agreements and any evidence of consent you need to retain. A banner alone cannot establish compliance.

## Connect Google Tag Manager

**Give container publishing rights only to people you trust to administer the site.** [Third-party scripts](https://cheatsheetseries.owasp.org/cheatsheets/Third_Party_Javascript_Management_Cheat_Sheet.html) run with the page’s privileges. A signed-in administrator can visit a public page in the same browser. A tag running there can make requests to Plinth using that session, even though the editor itself never loads the container. Consent settings govern when tags should run. They do not isolate code from the site.

Have clients propose changes for a trusted publisher to review. If a client or agency needs independent publishing rights without administrative trust, leave the container disconnected on this installation. Use a separate browser profile for administration and keep live tags off restored copies.

Enter only the public web container ID beginning with `GTM-`. Do not paste a script, an Analytics measurement ID or a credential. Avoid installing a second container or a competing consent manager through a theme or plugin.

| Mode | What the visitor's browser does |
| --- | --- |
| Off | Requests no Plinth consent assets or GTM script. |
| Basic | Waits for at least one optional grant before loading the configured container. A fresh rejection loads no container. With a blank ID, only the local controls run. |
| Advanced | Requires a container ID. Loads GTM after applying denied defaults, even before a choice or on rejection. Google tags can make cookieless requests. Review what these send before choosing this mode. |

Plinth sets the four [Google Consent Mode v2](https://developers.google.com/tag-platform/security/guides/consent) signals to denied before the container starts. Add only the templates you need. An omitted signal stays denied, including after **Accept all**.

| Category template | Google signal |
| --- | --- |
| Analytics | `analytics_storage` |
| Advertising storage | `ad_storage` |
| Advertising data | `ad_user_data` |
| Personalised ads | `ad_personalization` |
| Functionality | `functionality_storage` |
| Personalisation | `personalization_storage` |
| Security | `security_storage` |

Custom categories remain separate from the Google signals. A grant for session replay alone does not grant Analytics or advertising consent.

## Gate a custom tag

Suppose your replay provider should run only when **Session replay** is ticked. In GTM, set up these rules before publishing the container.

1. Create a **Data Layer Variable** using version 2. Set its name in the data layer to `plinth_consent.session_replay`. Give the variable a readable name such as **Replay permission**.
2. Add a **Custom Event** trigger for `plinth_consent_update`. Choose **Some Custom Events** and require **Replay permission** to equal `granted`.
3. Give the replay tag that trigger. Remove any broader trigger that could load it first, including **All Pages**. Check tags that load other tags. Use appropriate [additional consent checks](https://support.google.com/tagmanager/answer/10718549?hl=en) for Google consent types. A custom data layer variable is distinct from Google's built-in consent types.
4. Configure the vendor's own consent and withdrawal handling. For a one-time loader, use a once-per-page firing limit to avoid duplicates when choices change. Test tagging in a controlled environment before publishing.

The [data layer](https://developers.google.com/tag-platform/tag-manager/datalayer) receives a `plinth_consent` object keyed by category. Values are the strings `granted` or `denied`. Plinth sends the update event on a saved or restored decision, including rejection and withdrawal. An event by itself is never permission. A custom browser integration can listen for `plinth:consent` on the window. Its detail contains the same category values.

## Check a publication

- Open a new browser profile. In Basic mode, check the Network panel before choosing and again after **Reject all**. No request to the configured GTM container should appear.
- On a staging site with approved test tags, grant Analytics alone. Confirm the analytics signal is granted and the replay tag stays blocked. Test advertising alone and each custom category alone, then try combined grants. Check each tag’s trigger and requests. Loading the container alone proves nothing about an individual vendor’s behaviour. Inspect requests to third parties as well as stored cookies. In Advanced mode, also inspect pre-choice traffic. A tag with a broad trigger can run once any other category allows the container to load.
- Open another page and check **Cookie settings**. Withdraw permission. Plinth updates the signals and reloads a page with a running container when a grant is removed. Confirm the tag stays stopped. Check each vendor's requirements for removing storage or deleting data already sent. Plinth cannot undo an earlier transfer or control unrelated scripts.
- Check the popup and policy page on a phone and using a keyboard. The public policy text and service list remain readable without JavaScript. Sign-in, the editor, draft previews, search results, error pages and protected pages never start this integration.

Plinth stores the version, selected keys and expiry in `plinth.consent.v1` on the current browser origin. A choice is valid for up to 180 days. If storage is unavailable it lasts only for the page. No visitor choice log is kept on the server. A change to the banner, categories, services, policy selection, mode or container prompts for a fresh choice on the next publication. If you changed only the policy wording or a tag outside Plinth, tick **Ask everyone again on the next publication** before saving and publishing.
