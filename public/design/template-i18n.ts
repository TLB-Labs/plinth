import type {Site} from '../../types/content.ts'
import type {Labels} from '../admin/admin-i18n.ts'
import {adminLanguage,translateAdmin} from '../admin/admin-i18n.ts'
import {scopes} from './layouts.ts'
import {postFormats} from '../site/content.ts'

const messages={
  'New template':['Nouveau modèle','Nueva plantilla','Neue Vorlage'],
  'Design a layout once for many entries. Publish the site to make changes live.':['Créez une mise en page pour plusieurs contenus. Publiez le site pour appliquer les modifications.','Diseña una plantilla para varias entradas. Publica el sitio para aplicar los cambios.','Gestalte ein Layout für viele Einträge. Veröffentliche die Website, um die Änderungen zu übernehmen.'],
  'Search templates':['Rechercher des modèles','Buscar plantillas','Vorlagen suchen'],
  'Template view':['Affichage des modèles','Vista de plantillas','Vorlagenansicht'],
  'Grid view':['Vue en grille','Vista de cuadrícula','Rasteransicht'],
  'List view':['Vue en liste','Vista de lista','Listenansicht'],
  'Your templates':['Vos modèles','Tus plantillas','Deine Vorlagen'],
  'Available layouts':['Mises en page disponibles','Diseños disponibles','Verfügbare Layouts'],
  'Needs attention':['À vérifier','Requiere atención','Zu überprüfen'],
  '{count} result':['{count} résultat','{count} resultado','{count} Ergebnis'],
  '{count} results':['{count} résultats','{count} resultados','{count} Ergebnisse'],
  'No templates found':['Aucun modèle trouvé','No se han encontrado plantillas','Keine Vorlagen gefunden'],
  'Try a different name or status.':['Essayez un autre nom ou état.','Prueba con otro nombre o estado.','Versuche einen anderen Namen oder Status.'],
  'Create template':['Créer le modèle','Crear plantilla','Vorlage erstellen'],
  'Create template for {name}':['Créer un modèle pour {name}','Crear plantilla para {name}','Vorlage für {name} erstellen'],
  'Edit design':['Modifier le design','Editar diseño','Design bearbeiten'],
  'Edit design for {title}':['Modifier le design de {title}','Editar diseño de {title}','Design für {title} bearbeiten'],
  'Activate':['Activer','Activar','Aktivieren'],
  'Deactivate':['Désactiver','Desactivar','Deaktivieren'],
  'Settings for {title}':['Réglages de {title}','Ajustes de {title}','Einstellungen für {title}'],
  'Duplicate {title}':['Dupliquer {title}','Duplicar {title}','{title} duplizieren'],
  'Delete {title}':['Supprimer {title}','Eliminar {title}','{title} löschen'],
  'Delete {title}?':['Supprimer {title} ?','¿Eliminar {title}?','{title} löschen?'],
  'Entries keep their content and use the next available layout. Publish the site to update live pages.':['Les contenus sont conservés et utilisent la prochaine mise en page disponible. Publiez le site pour actualiser les pages en ligne.','Las entradas conservan su contenido y usan el siguiente diseño disponible. Publica el sitio para actualizar las páginas públicas.','Einträge behalten ihren Inhalt und verwenden das nächste verfügbare Layout. Veröffentliche die Website, um die Seiten zu aktualisieren.'],
  'Template activated in draft':['Modèle activé dans le brouillon','Plantilla activada en el borrador','Vorlage im Entwurf aktiviert'],
  'Template deactivated in draft':['Modèle désactivé dans le brouillon','Plantilla desactivada en el borrador','Vorlage im Entwurf deaktiviert'],
  'Template removed from draft':['Modèle supprimé du brouillon','Plantilla eliminada del borrador','Vorlage aus dem Entwurf entfernt'],
  'Duplicate template':['Dupliquer le modèle','Duplicar plantilla','Vorlage duplizieren'],
  'Template settings':['Réglages du modèle','Ajustes de la plantilla','Vorlageneinstellungen'],
  'Template name':['Nom du modèle','Nombre de la plantilla','Vorlagenname'],
  'Template saved':['Modèle enregistré','Plantilla guardada','Vorlage gespeichert'],
  'Choose a template name.':['Choisissez un nom de modèle.','Elige un nombre para la plantilla.','Wähle einen Vorlagennamen.'],
  'There are no other compatible layout locations.':['Aucun autre emplacement compatible.','No hay otras ubicaciones compatibles.','Es gibt keine weiteren passenden Layoutpositionen.'],
  'Entry content stays separate from its template. Header and footer blocks are copied from your home page unless they already belong to a synced section.':['Le contenu reste séparé du modèle. L’en-tête et le pied de page sont copiés depuis l’accueil sauf s’ils appartiennent déjà à une section synchronisée.','El contenido se mantiene separado de la plantilla. Se copian la cabecera y el pie de la página de inicio salvo si ya pertenecen a una sección sincronizada.','Die Inhalte bleiben von der Vorlage getrennt. Kopf- und Fußzeile werden von der Startseite kopiert, sofern sie nicht bereits zu einem synchronisierten Abschnitt gehören.'],
  'Use for':['Utiliser pour','Usar para','Verwenden für'],
  'Open editor':['Ouvrir l’éditeur','Abrir editor','Editor öffnen'],
  '{title} copy':['Copie de {title}','Copia de {title}','Kopie von {title}'],
  'Use exactly one visible Entry content block.':['Utilisez un seul bloc Contenu de l’entrée visible.','Usa exactamente un bloque visible de Contenido de la entrada.','Verwende genau einen sichtbaren Block für den Eintragsinhalt.'],
  'Use exactly one visible Query results block.':['Utilisez un seul bloc Résultats de requête visible.','Usa exactamente un bloque visible de Resultados de consulta.','Verwende genau einen sichtbaren Block für Abfrageergebnisse.'],
  'Open the editor to preview this design.':['Ouvrez l’éditeur pour prévisualiser ce design.','Abre el editor para ver este diseño.','Öffne den Editor für eine Vorschau dieses Designs.'],
  'Entry content':['Contenu de l’entrée','Contenido de la entrada','Eintragsinhalt'],
  'Example entry':['Exemple de contenu','Entrada de ejemplo','Beispieleintrag'],
  'Front page':['Page d’accueil','Página de inicio','Startseite'],
  'Only the home page.':['Uniquement la page d’accueil.','Solo la página de inicio.','Nur die Startseite.'],
  'Posts page':['Page des articles','Página de entradas','Beitragsseite'],
  'Latest posts on the home page or a page chosen under Reading.':['Articles récents sur l’accueil ou une page choisie dans Lecture.','Últimas entradas en el inicio o en la página elegida en Lectura.','Neueste Beiträge auf der Startseite oder einer unter Lesen ausgewählten Seite.'],
  'Standard pages without an individual override.':['Pages sans modèle individuel.','Páginas sin una plantilla individual.','Seiten ohne eigene Vorlage.'],
  'The layout around each article.':['La mise en page de chaque article.','El diseño que rodea cada artículo.','Das Layout um jeden Beitrag.'],
  'Individual entries of this type.':['Contenus individuels de ce type.','Entradas individuales de este tipo.','Einzelne Einträge dieses Typs.'],
  'All archives':['Toutes les archives','Todos los archivos','Alle Archive'],
  'The posts archive and any collection without a specific template.':['L’archive des articles et les collections sans modèle dédié.','El archivo de entradas y las colecciones sin plantilla específica.','Das Beitragsarchiv und alle Sammlungen ohne eigene Vorlage.'],
  'Category archives':['Archives par catégorie','Archivos de categorías','Kategoriearchive'],
  'Entries grouped by category.':['Contenus regroupés par catégorie.','Entradas agrupadas por categoría.','Nach Kategorie gruppierte Einträge.'],
  'Tag archives':['Archives par étiquette','Archivos de etiquetas','Schlagwortarchive'],
  'Entries sharing a tag.':['Contenus avec la même étiquette.','Entradas con la misma etiqueta.','Einträge mit demselben Schlagwort.'],
  'Post format archives':['Archives par format','Archivos de formatos','Beitragsformatarchive'],
  'All posts that use a particular format.':['Tous les articles d’un même format.','Todas las entradas de un mismo formato.','Alle Beiträge eines bestimmten Formats.'],
  'Author archives':['Archives par auteur','Archivos de autores','Autorenarchive'],
  'An author’s profile and posts.':['Profil et articles d’un auteur.','Perfil y entradas de un autor.','Profil und Beiträge eines Autors.'],
  'Date archives':['Archives par date','Archivos por fecha','Datumsarchive'],
  'Posts from a month or year.':['Articles d’un mois ou d’une année.','Entradas de un mes o año.','Beiträge aus einem Monat oder Jahr.'],
  '{name} archives':['Archives de {name}','Archivos de {name}','Archive für {name}'],
  'Entries sharing a {term} term.':['Contenus avec le même terme de la taxonomie {term}.','Entradas con el mismo término de la taxonomía {term}.','Einträge mit demselben Begriff der Taxonomie {term}.'],
  '{name} archive':['Archives de {name}','Archivo de {name}','Archiv für {name}'],
  'The public collection for this type.':['La collection publique de ce type.','La colección pública de este tipo.','Die öffentliche Sammlung für diesen Typ.'],
  'Search results':['Résultats de recherche','Resultados de búsqueda','Suchergebnisse'],
  'Results for a visitor’s search.':['Résultats de la recherche d’un visiteur.','Resultados de una búsqueda del visitante.','Treffer für eine Suchanfrage.'],
  '404 page':['Page 404','Página 404','404-Seite'],
  'When a visitor opens an unknown address.':['Pour une adresse introuvable.','Cuando se abre una dirección desconocida.','Beim Aufruf einer unbekannten Adresse.'],
  'Query card':['Carte de résultat','Tarjeta de resultado','Ergebniskarte'],
  'Repeat a custom design for each result in a post list or archive.':['Un même design pour chaque résultat d’une liste ou archive.','El mismo diseño para cada resultado en una lista o archivo.','Ein eigenes Design für jedes Ergebnis in einer Beitragsliste oder einem Archiv.'],
  'Individual entries':['Contenus individuels','Entradas individuales','Einzelne Einträge'],
  'Assign this layout in page or post settings.':['À attribuer dans les réglages d’une page ou d’un article.','Asigna este diseño en los ajustes de una página o entrada.','In den Seiten- oder Beitragseinstellungen zuweisen.'],
  '{format} posts':['Articles au format {format}','Entradas de formato {format}','Beiträge im Format {format}'],
  'Use instead of the Posts template for this format.':['Remplace le modèle Articles pour ce format.','Sustituye a la plantilla Entradas para este formato.','Ersetzt die Beitragsvorlage für dieses Format.']
}

export const tr=(key:string,values?:Labels)=>translateAdmin(adminLanguage(),key,values,messages)

// Translate interface text while keeping user-defined type and taxonomy names intact.
export function templateChoices(site:Site) {
  return scopes(site).map(([slug,title,detail])=>{
    if(slug.startsWith('format-')) {
      const [,format]=postFormats.find(([key])=>'format-'+key===slug)!
      return [slug,tr('{format} posts',{format:tr(format)}),tr(detail)]
    }
    if(slug.startsWith('taxonomy-')) {
      const tax=site.taxonomies!.find(t=>'taxonomy-'+t.slug===slug)!
      return [slug,tr('{name} archives',{name:tax.name}),tr('Entries sharing a {term} term.',{term:tax.singular!.toLowerCase()})]
    }
    if(slug.startsWith('type-')) return [slug,tr('{name} archive',{name:site.types!.find(type=>'type-'+type.slug===slug)!.name}),tr(detail)]
    if(slug.startsWith('single-') && !['single-page','single-post'].includes(slug)) return [slug,title,tr(detail)]
    return [slug,tr(title),tr(detail)]
  })
}
