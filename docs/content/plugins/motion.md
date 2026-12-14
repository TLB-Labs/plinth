# Plinth Motion

Let visitors turn a product, sculpture or other object as they scroll. They can also inspect it from different angles and zoom in. Try the three built-in shapes before preparing your own 3D file.

This [included plugin](../developers/extensions.md#included-plugins) ships with Plinth v0.2.0 and later. It starts off.

## Add a viewer

1. As an administrator, open **Plugins → Install plugin**, select **Plinth Motion** and choose **Activate in this draft**.
2. Open a page in the visual editor. Choose **Insert**, search for **Plinth Motion** and add the block to a section. Select the block and open **Content**.
3. Leave **3D model (.glb)** empty to choose **Orbital rings**, **Twisted coil** or **Trefoil knot**. Pick a **Shape color** and try **Satin**, **Matte clay** or **Polished metal**. Choosing your own model replaces the shape and uses the materials in the file.
4. Write a short **Model description** such as “Blue teapot with a brass handle and a long curved spout.” Choose a **Poster image** that shows the important features. Put essential details such as dimensions and purchase options in ordinary blocks beside the viewer.
5. Under **Style → Block styles**, set the **Backdrop**, **Viewer height** and **Viewer corners**. Switch to Tablet or Mobile to override these settings. Try a height of 320 px on a phone and check that the object fits.
6. The editable canvas shows the poster, a shape illustration or the model description. Open **Preview** to interact with the object. Check a narrow screen and **Preview in a new tab**. Publish the **site** to release the plugin activation and page together.

## Choose the movement

| Motion | Behavior |
| --- | --- |
| **Follow scroll** | The object turns as the viewer travels from the bottom of the window to the top. Set **Rotation on scroll** between 15° and 1,080°. A quarter turn is 90°. Scrolling back reverses the movement. |
| **Continuous turntable** | The object turns while it is visible. **Seconds per turn** sets the time for one revolution, from 4 to 120 seconds. A larger value gives a slower turn. |
| **Start paused** | The object stays still until the visitor rotates it or presses play to start the turntable. |

**Starting angle** sets the initial orientation in degrees. **Reverse rotation** changes the direction of automatic movement. Use **Initial zoom** from 50% to 150% to adjust the framing. Check the entire rotation for clipping, especially if the object is long or the viewer is narrow.

For a product detail, try **Follow scroll** with **Rotation on scroll** set to 90° and **Initial zoom** at 90%. Place some content before and after the viewer so there is room to scroll. A flat, single-sided model can disappear when its back faces the camera. Limit the rotation or export a double-sided material.

## Use a local model

Export a static scene as a self-contained [binary glTF 2.0 file](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html) with a `.glb` extension. Upload it to the site's media library and select it in **3D model (.glb)**. Clear that field to switch back to a built-in shape.

- Use one scene, one binary buffer and triangle meshes. The file can be up to 16 MiB, including up to 1 MiB of JSON. Aim for a much smaller file for mobile visitors.
- Keep the scene within 512 nodes and 32 levels. Each node can appear only once in the tree. The combined view allows up to 256 mesh primitives, 500,000 vertices and 500,000 triangles. Repeated instances count towards those totals.
- Use standard metallic and roughness materials. Embed up to eight PNG or JPEG images. Keep each side at or below 4,096 pixels and all images together at or below 16,777,216 pixels. For example, four 2,048 × 2,048 images use the whole allowance. Multiple texture definitions for an image count separately against the same limit.
- Remove cameras, animations, skins, morph targets, sparse accessors and extensions, including compression extensions. Embed the resources directly in the binary buffer. External files, web links and data URLs are unsupported.

If an upload fails, export only the selected mesh, disable animation and compression, reduce texture sizes and try again. Use a poster that still makes sense if the 3D view is unavailable.

## Visitor controls and loading

Drag to rotate, or focus the model and use the arrow keys. Dragging or pressing an arrow pauses the movement. Use **Zoom in** and **Zoom out** on touch screens or press **+** and **−** on the keyboard. Press **Space** to toggle playback. **Reset view** or **Home** restores the starting angle and zoom and pauses playback.

A visitor's reduced-motion preference starts the viewer paused. They can still rotate, zoom or press play. The page waits until the block is near the viewport before loading the local renderer and model. Drawing stops offscreen or when the tab is hidden. With JavaScript disabled, WebGL 2 unavailable or a failed model download, the static poster or description remains in place.
