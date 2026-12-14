# Discoverable actions

Plinth calls a single operation with a declared permission, input and result an **ability**. The model follows the [WordPress Abilities API](https://developer.wordpress.org/apis/abilities-api/). The paths, payloads and plugin code are native to Plinth. A client can list the actions available to its account, read their schemas and invoke one without loading the editor.

Use [REST authentication](api.md#authentication-and-draft-versions) for every request. Anonymous clients and the unconfigured local editor have no access. Application passwords have the same role as their owner. Clients can always read their own basic account information. The API omits other actions the account cannot use, including plugin actions hidden from REST or inactive on the published site.

## Inspect the catalog

| Request | Result |
| --- | --- |
| `GET /api/v1/abilities` | A paginated catalog. Filter by `category` and paginate with `page` and `per_page`. |
| `GET /api/v1/abilities/categories` | Categories with visible actions. Append a slug for one category. |
| `GET /api/v1/abilities/core/create-draft` | The label, description, category, permission, HTTP method, execution path, input schema and output schema. |

Use the advertised `method` and `path`. Read operations take a URL-encoded JSON object in the `input` query parameter. Omitting it sends an empty object. Keep sensitive data out of URLs. Write operations use POST with a single `input` object in a JSON envelope of at most 1 MiB. Plinth validates inputs before invoking the handler. Successful calls return `{item}`. Bad input returns 400, the wrong method returns 405, and an unavailable or unauthorized ability returns 404.

| Name | Purpose |
| --- | --- |
| `core/get-user-info` | Return the signed-in user's ID, display name and role. |
| `core/get-site-info` | Return the site name, theme, current working version and whether a publication exists. |
| `core/find-entries` | Find entries by optional title or slug query, content type and limit. The default is 20 and the maximum is 100. |
| `core/get-entry` | Supply an editable entry ID to read its title, status, URL and plain text. |
| `core/create-draft` | Supply the version, title, content and optional type. Defaults to a post. Pages require editor or administrator access. |
| `core/get-designs` | Administrators can list templates and patterns in the draft. |
| `ReadingTime/estimate-time` | When Reading time is active in a release, estimate minutes for supplied plain text using the published reading speed. |

Core content actions respect the current editing scope and omit Trash. A draft URL may not yet be public. The following TypeScript example creates a draft post on a local site. Save it as `actions.mts` and run `node actions.mts` with Node.js 24 or newer. Set the application password in the environment of a trusted server-side client.

```ts
const root = 'http://127.0.0.1:4090/api/v1/abilities/'
const password = process.env.PLINTH_APP_PASSWORD
if (!password) throw Error('Set PLINTH_APP_PASSWORD')
const headers = {Authorization:'Bearer ' + password, 'Content-Type':'application/json'}

async function run(name: string, input?: Record<string, unknown>) {
  const response = await fetch(root + name + '/run', {
    headers,
    method: input ? 'POST' : 'GET',
    body: input ? JSON.stringify({input}) : undefined
  })
  if (!response.ok) throw Error('Request failed with HTTP ' + response.status)
  const result: unknown = await response.json()
  if (!result || typeof result !== 'object' || !('item' in result) ||
      !result.item || typeof result.item !== 'object') throw Error('Expected an item')
  return result.item
}

const info = await run('core/get-site-info')
if (!('version' in info) || typeof info.version !== 'number') throw Error('Missing version')
const post = await run('core/create-draft', {
  version:info.version, title:'Spring collection', content:'The studio opens on Friday.'
})
console.log(post)
```

A version conflict returns 409. Read the latest state and reconcile the change before retrying. Creating a draft runs the normal content checks and revision history and leaves the publication alone.

## Register an operator action

Add an `abilities` property to a [server-only plugin](extensions.md#server-only-code). The file name supplies the namespace. The action key starts with a lowercase letter and accepts lowercase letters, digits and hyphens. Choose a category from `site`, `content`, `design`, `user` or `plugins`, and a permission from `write`, `site` or `admin`. REST registration requires `showInRest: true`. See ReadingTime.server.ts (`plugins/ReadingTime.server.ts`) for a complete read-only example.

```ts
import type {ServerPlugin} from 'plinth-cms'

const noteSchema = {
  type:'object',
  properties:{note:{type:'string',maxLength:500}},
  required:['note'],
  additionalProperties:false
}
export default {
  abilities:{
    'save-note':{
      label:'Save internal plugin note',
      description:'Replace the internal note held by this plugin.',
      category:'plugins', permission:'admin', showInRest:true, readOnly:false,
      inputSchema:noteSchema, outputSchema:noteSchema,
      handle({input,setOption}) {
        if (!setOption || !input || typeof input !== 'object' ||
            !('note' in input) || typeof input.note !== 'string') {
          throw Error('A text note and write permission are required.')
        }
        setOption('note',input.note)
        return {note:input.note}
      }
    }
  }
} satisfies ServerPlugin
```

Only trusted operator modules can register schemas. The server uses [Ajv](https://ajv.js.org/guide/getting-started.html) in strict mode with synchronous JSON Schema draft-07 object schemas and `additionalProperties: false`. In v0.2.2 and later an invalid public definition stops that plugin from registering. Check [plugin recovery](../operations/troubleshooting.md#a-plugin-prevents-startup) and fix the module. Handlers can be asynchronous and receive the validated input, actor ID and role, released plugin settings, public entries, escaping and plugin option helpers.

Only writable actions receive `setOption`. Changes through this helper are staged until the handler returns, the same user and publication are confirmed, and the serialized result passes its schema. The staged options then commit together. A schema error leaves them untouched. The transaction covers only those options. Operator code has full server privileges, and external effects performed by a handler cannot be rolled back by Plinth.
