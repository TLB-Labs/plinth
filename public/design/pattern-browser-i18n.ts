import type {Labels} from '../admin/admin-i18n.ts'
import {adminLanguage,translateAdmin} from '../admin/admin-i18n.ts'
import {tr as templateText} from './template-i18n.ts'

const labels={
  'Header':['En-tête','Cabecera','Kopfzeile'],
  'Footer':['Pied de page','Pie de página','Fußzeile'],
  'Pattern':['Composition','Patrón','Muster'],
  'Site template':['Modèle du site','Plantilla del sitio','Website-Vorlage'],
  'Page template':['Modèle de page','Plantilla de página','Seitenvorlage'],
  'Synced':['Synchronisée','Sincronizado','Synchronisiert'],
  'Independent':['Indépendante','Independiente','Unabhängig'],
  'No linked copies':['Aucune copie liée','Sin copias vinculadas','Keine verknüpften Kopien'],
  '{count} linked copy':['{count} copie liée','{count} copia vinculada','{count} verknüpfte Kopie'],
  '{count} linked copies':['{count} copies liées','{count} copias vinculadas','{count} verknüpfte Kopien'],
  'Open {title} in the builder':['Ouvrir {title} dans l’éditeur','Abrir {title} en el editor','{title} im Editor öffnen'],
  'Rename {title}':['Renommer {title}','Renombrar {title}','{title} umbenennen'],
  'Export {title}':['Exporter {title}','Exportar {title}','{title} exportieren'],
  'Search linked copies':['Rechercher des copies liées','Buscar copias vinculadas','Verknüpfte Kopien suchen'],
  'Choose a linked copy to edit. Shared changes apply to every linked copy in the draft.':['Choisissez la copie liée à modifier. Les modifications partagées s’appliquent à toutes les copies liées du brouillon.','Elige una copia vinculada para editarla. Los cambios compartidos se aplican a todas las copias vinculadas del borrador.','Wähle eine verknüpfte Kopie zum Bearbeiten. Gemeinsame Änderungen gelten für alle verknüpften Kopien im Entwurf.'],
  'All patterns':['Toutes les compositions','Todos los patrones','Alle Muster'],
  'Independent patterns':['Compositions indépendantes','Patrones independientes','Unabhängige Muster'],
  'Headers':['En-têtes','Cabeceras','Kopfzeilen'],
  'Footers':['Pieds de page','Pies de página','Fußzeilen'],
  'Page templates':['Modèles de page','Plantillas de página','Seitenvorlagen'],
  'Import pattern':['Importer une composition','Importar patrón','Muster importieren'],
  'Open a design in the builder or choose a linked copy to edit it in place. Independent copies are not tracked.':['Ouvrez une composition dans l’éditeur ou choisissez une copie liée à modifier sur place. Les copies indépendantes ne sont pas répertoriées.','Abre un diseño en el editor o elige una copia vinculada para editarla en su ubicación. Las copias independientes no se registran.','Öffne ein Design im Editor oder bearbeite eine verknüpfte Kopie direkt vor Ort. Unabhängige Kopien werden nicht erfasst.'],
  'Search patterns and locations':['Rechercher une composition ou un emplacement','Buscar patrones y ubicaciones','Muster und Orte suchen'],
  'Filter patterns':['Filtrer les compositions','Filtrar patrones','Muster filtern'],
  'No matching patterns':['Aucune composition correspondante','No hay patrones coincidentes','Keine passenden Muster'],
  'Try another name or location.':['Essayez un autre nom ou emplacement.','Prueba con otro nombre o ubicación.','Versuche einen anderen Namen oder Ort.'],
  'Save your first pattern':['Enregistrez votre première composition','Guarda tu primer patrón','Speichere dein erstes Muster'],
  'In the builder, select a section and choose Patterns → Save selection. Turn on syncing to link future copies.':['Dans l’éditeur, sélectionnez une section puis enregistrez-la dans Compositions. Activez la synchronisation pour lier les prochaines copies.','En el editor, selecciona una sección y guárdala en Patrones. Activa la sincronización para vincular las futuras copias.','Wähle im Editor einen Abschnitt und speichere ihn unter Vorlagen. Aktiviere die Synchronisierung, um künftige Kopien zu verknüpfen.'],
  'Plinth pattern JSON file':['Fichier JSON de composition Plinth','Archivo JSON de patrón Plinth','Plinth-Vorlage als JSON-Datei'],
  'Checking pattern…':['Vérification de la composition…','Comprobando el patrón…','Muster wird geprüft…'],
  'Adds a new library item. Existing designs stay unchanged. Media files stay on the original site.':['Ajoute un élément à la bibliothèque. Les créations existantes restent inchangées. Les médias restent sur le site d’origine.','Añade un elemento a la biblioteca. Los diseños actuales no cambian. Los archivos multimedia permanecen en el sitio original.','Erstellt einen neuen Bibliothekseintrag. Bestehende Designs bleiben unverändert. Medien bleiben auf der ursprünglichen Website.'],
  'Choose a pattern file up to 32 MiB.':['Choisissez un fichier de composition de 32 Mio maximum.','Elige un archivo de patrón de hasta 32 MiB.','Wähle eine Musterdatei mit höchstens 32 MiB.'],
  'Choose a valid Plinth pattern JSON file.':['Choisissez un fichier JSON de composition Plinth valide.','Elige un archivo JSON de patrón de Plinth válido.','Wähle eine gültige JSON-Datei mit einem Plinth-Muster.'],
  'Pattern imported':['Composition importée','Patrón importado','Muster importiert'],
  'This removes the library item. Existing blocks keep their content and become independent.':['L’élément sera supprimé de la bibliothèque. Les blocs existants conservent leur contenu et deviennent indépendants.','Se elimina el elemento de la biblioteca. Los bloques existentes conservan su contenido y se vuelven independientes.','Der Bibliothekseintrag wird entfernt. Bestehende Blöcke behalten ihre Inhalte und werden unabhängig.'],
  'Library item deleted':['Élément supprimé de la bibliothèque','Elemento eliminado de la biblioteca','Bibliothekseintrag gelöscht'],
  'Pattern name':['Nom de la composition','Nombre del patrón','Mustername'],
  'The duplicate starts a new group of linked copies.':['Le double forme un nouveau groupe de copies liées.','El duplicado inicia un nuevo grupo de copias vinculadas.','Das Duplikat beginnt eine neue Gruppe verknüpfter Kopien.'],
  'Choose a pattern name.':['Choisissez un nom de composition.','Elige un nombre para el patrón.','Wähle einen Musternamen.'],
  'Library item duplicated':['Élément dupliqué','Elemento duplicado','Bibliothekseintrag dupliziert'],
  'Library item renamed':['Élément renommé','Elemento renombrado','Bibliothekseintrag umbenannt']
}

export const tr=(key:string,values?:Labels)=>Object.hasOwn(labels,key)?translateAdmin(adminLanguage(),key,values,labels):templateText(key,values)
