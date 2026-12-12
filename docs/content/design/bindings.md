# Dynamic content

Use one card design for a whole collection. Each heading, description, button and image can read from the current entry while keeping the typography and layout you chose.

1. Select a block and open **Content → Dynamic content**.
2. Choose a source. For example, set a heading’s **Text source** to **Entry title** and a button’s **Destination source** to **Entry permalink**.
3. For a custom value, select a field by name or choose **Enter field key…**. The menu lists fields on the current entry and fields defined for its content type. Field names are case-sensitive.
4. In a single-entry template or query card, switch **Preview with** in Layers to test different entries. A post list resolves the card separately for each result.

| Block | Property | Available sources |
| --- | --- | --- |
| Heading, paragraph, button, link, brand | Text | Entry title, saved excerpt, custom field |
| Button, link, brand | Destination | Entry permalink, custom field |
| Image | Image | Featured image, custom field containing a local image path |
| Image | Alt text | Featured image alt, entry title, custom field |

The block keeps its original values as fallbacks. Empty or missing fields, unsupported URLs and invalid media paths use the corresponding fallback. Edit these values in **Content**. **Unlink** restores one property, including any original inline formatting. Double-clicking bound text opens the source controls. Each binding change can be undone.

Custom fields supply plain text. Choose only fields intended for visitors. Keys start with a letter and can contain letters, numbers, underscores and hyphens. Protected keys beginning with an underscore, prototype properties and nested paths are unavailable. Bindings cannot read another entry or account.

For links, use an HTTP or HTTPS URL, a local path beginning with a single slash, a fragment, a phone link or an email link. Image fields accept local Plinth image paths under `/images/` or `/uploads/`, such as `/images/coast.webp`. Set an alt source separately so that the description follows the image.
