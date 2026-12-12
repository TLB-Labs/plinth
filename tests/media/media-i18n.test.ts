import test from 'node:test'
import assert from 'node:assert/strict'
import { setAdminLanguage } from '../../public/admin/admin-i18n.ts'
import { mt, mediaCount, mediaError, mediaSize } from '../../public/media/media-i18n.ts'
import { inspectPhoto } from '../../public/media/media.ts'

test('media and shared dashboard labels follow the current language without translating file titles',()=>{
  const name='Trash " & <b>{count}</b>'
  for(const [lang,library,remove,cancel,track] of [
    ['fr','Médiathèque','Retirer '+name,'Annuler','Pistes de texte'],
    ['es','Biblioteca de medios','Quitar '+name,'Cancelar','Pistas de texto'],
    ['de','Mediathek',name+' entfernen','Abbrechen','Textspuren'],
    ['en','Media library','Remove '+name,'Cancel','Text tracks']
  ]) {
    setAdminLanguage(lang)
    assert.equal(mt('Media library'),library)
    assert.equal(mt('Remove {name}',{name}),remove)
    assert.equal(mt('Cancel'),cancel)
    assert.equal(mt('Text tracks'),track)
    assert.ok(mt('Attached to {entry}',{entry:name}).includes(name))
    if (lang!=='en') {
      for (const label of ['Unattached','Unavailable entry','Filter by attachment','Attachment changed. Refresh the library and try again.']) {
        assert.notEqual(mediaError(label),label)
      }
    }
  }
})

test('media counts, size units and progress use dashboard locale conventions',()=>{
  const files=(n:number)=>mediaCount(n,'{count} file','{count} files')
  setAdminLanguage('fr')
  assert.equal(files(0),'0 fichier')
  assert.equal(files(2),'2 fichiers')
  assert.equal(mediaSize(1025),'2 Ko')
  assert.equal(mediaSize(1.5*1048576),'1,5 Mo')
  setAdminLanguage('de')
  assert.equal(files(1),'1 Datei')
  assert.equal(mt('Uploading {current} of {total}…',{current:1,total:4}),'Datei 1 von 4 wird hochgeladen…')
  setAdminLanguage('en')
  assert.equal(files(0),'0 files')
  assert.equal(mediaSize(1.5*1048576),'1.5 MB')
})

test('photo warnings and media validation errors preserve formats, limits and usage sources',async()=>{
  setAdminLanguage('es')
  const info=await inspectPhoto(new File(['GIF89a\x01\x00\x01\x00'],'sample.gif'))
  assert.equal(info.reason,'El GIF podría estar animado. Conserva el original.')
  assert.equal(mediaError('Maximum file size is 64 MB for this format.'),'El tamaño máximo para este formato es de 64 MB.')
  assert.equal(mediaError('Incomplete file.'),'Archivo incompleto.')
  setAdminLanguage('fr')
  assert.match(mediaError('This file is still referenced by a revision. Leave it in Trash to keep the URL working.'),/dans une révision/)
  assert.equal(mediaError('Unknown server error.'),'Unknown server error.')
  setAdminLanguage('en')
})
