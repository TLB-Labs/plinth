# Framing images and galleries

Select an **Image** and open **Style → Image**. For a **Gallery**, open **Content → Gallery**. Framing and filters affect this block across all device sizes. Other uses of the same file keep their own settings.

## Fit and focal point

- **Original ratio** follows the uploaded image’s proportions.
- **Cover** fills the selected aspect ratio. When the image is wider or taller than its frame, the focal point determines which part stays in view.
- **Contain** keeps the entire image visible in the selected frame. Its focal point positions the image in the available space.

Click or drag on the original image in the inspector. The canvas previews the change as you drag. Release to commit one undo step, or press Escape to cancel. With the thumbnail focused, use an arrow key to move one percentage point or hold Shift to move ten. Enter centers the marker. You can also type exact X and Y percentages, measured from the upper left. **Reset** removes the custom position.

Set **Image radius** in pixels to round the image independently of its caption. Clear the field to inherit the block radius. **Look** applies a preset filter. Choose **Original** to remove the filter.

## Section covers

Select a section, or search for **Cover** in Insert to add a Hero. Under **Content → Cover media**, choose a **Background source**.

- **Images** uses your images in order. Add one for a still background or several for a slideshow.
- **Featured image (current entry)** uses the current entry’s featured image. An entry without one shows the first slide as a fallback. In a template, use **Preview with** to check different entries.
- **Video** uses a local MP4 or WebM from the media library. Choose, replace or remove the video here. The editor shows a still poster. Open Preview to check playback and the play or pause control. The video is muted and loops. Use a poster that works on its own for visitors who prefer reduced motion.

![The Cover media inspector showing a video source, the static poster and the option to replace the clip](../images/cover.jpg)

Background videos are decorative. Put essential information in text blocks or use a [video with captions](../publishing/media.md#captions-and-subtitles). In Preview and on the published site, video playback pauses when the cover leaves the viewport. With reduced motion enabled, the reader must choose Play to load the video. If the video cannot load, the poster stays visible.

Changing source keeps the slides and video. The fallback and poster share the first slide. Replacing either changes that slide. Switch to **Images** to manage the full sequence. Removing a video from a section leaves the file in the library.

Open **Style → Background** to adjust the overlay and focal point. The position applies to the entire slideshow, featured image and video. Without a poster, use the blank focal-point map and check the result in Preview. Keep text readable over every frame.

Turn on **Style → Size → Full height** to make a section at least as tall as the viewport. The previous minimum height returns when you switch it off. You can override this setting at tablet and mobile widths. In content-only mode, switch to **Edit design** to change the source, slides or layout.

Plinth accounts for the cover’s minimum height and each photo’s proportions when suggesting a file size to the browser. A tall phone screen may need a wider version of a landscape photo because both sides are cropped. Start with a large original and check the subject’s position on mobile. To change the headline and link with the image, use a [post carousel](../design/templates.md#feature-stories-in-a-carousel).

## Gallery layout

Under **Content → Gallery**, use **Grid** for equal columns. Choose **Flexible rows** to stretch images across the last row when it has fewer items. Set one to six columns and optionally change that count for tablet and mobile widths. Without a mobile override, galleries show at most two columns at 580 px and below.

Choose **Auto grid** to fit as many columns as the available width allows. Set the minimum tile width between 80 and 1,200 px. On very narrow screens a single tile shrinks to fit. These controls leave the original files and their order intact.

### Feature a photo in the grid

Choose **Grid** and set **Columns** to 3. Under **Image 1**, set **Column span** and **Row span** to 2. The first photo now covers four cells, with the next two photos stacked beside it. You can span up to six columns and four rows. Return both controls to 1 to restore a regular tile.

![A gallery with one large photograph spanning two rows and columns beside two smaller photographs, with both span controls set to 2](../images/gallery-grid.jpg)

With spans active, a single cell uses the gallery’s **Aspect ratio**, square by default. The caption shares the tile with the image, and long captions can make a row taller. **Cover** fills the frame using each image’s focal point. **Contain** and **Original ratio** show the whole photo inside the frame. The expanded view always shows the full image.

Column spans shrink to fit the available columns. Mobile and single-column layouts limit each image to one row. Photos stay in reading order, so a wide photo that won’t fit moves to the next row and can leave a gap. Move the photos up or down to adjust the arrangement. Switching to **Auto grid** or **Flexible rows** keeps the spans for when you return to **Grid**.

## Duotone

Choose **Look → Duotone** and a preset to map dark and bright areas to a pair of colors. Editing either color switches the block to **Custom**. [Shared presets](../design/design.md#duotone-presets) follow site and theme changes. The same filter appears in the expanded viewer. The original file stays in color.

## Links and expansion

In **Content → Image link**, choose **On click**. You can leave an image inactive, expand it in a viewer, link the original file, choose a public page or post, or enter a URL. Internal links follow permalink changes. Unavailable entries and unsupported URLs stay inactive. Give a linked image a descriptive label if the alternative text does not describe its destination.

For galleries, **Image click** sets the default. Each image can keep **Gallery default** or override it. Reordering and replacing a gallery image preserve that slot’s focal point and link.

Choose **Expand image** and open Preview to try the viewer. It displays the uncropped original with the chosen filter and caption. Only images set to expand participate in gallery navigation. Use the previous and next buttons, the left and right arrow keys, or swipe horizontally across the picture. Press Escape or choose **Close image** to return focus to the image you opened.

On phones and tablets the picture follows your finger. A short drag springs back. Swipe farther or flick quickly to move one image, wrapping at either end. Pinch to zoom and pan normally while zoomed. With reduced motion enabled, swipes still work and changes are immediate.

The viewer uses available gallery thumbnails during a transition and requests the full image only when selected. If a thumbnail hasn’t loaded, the adjoining area stays blank during the drag. The viewer announces the position and caption when you change images. If the original fails to load, its alternative text and an error message appear and navigation stays available.
