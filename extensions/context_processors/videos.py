from markdown import Markdown
from ursus.config import config
from ursus.context_processors import EntryURI
from ursus.context_processors.markdown import (
    MarkdownProcessor as BaseMarkdownProcessor,
    ResponsiveImageProcessor,
    ResponsiveImagesExtension,
)
from extensions.utils import (
    is_video,
    make_figure_video_element,
    make_video_element,
)


class ResponsiveImageAndVideoProcessor(ResponsiveImageProcessor):
    """
    Extends `ResponsiveImageProcessor` by turning `<img src="…">` tags whose source points to a video file into a
    `<video>` element (optionally wrapped in a `<figure>` with a `<figcaption>` when the markdown had a title).
    """

    def _upgrade_img(self, img, parents):
        img_src = img.attrib.get("src", "")
        if not (img_src.startswith("/") or img_src.startswith(config.site_url + "/")):
            return

        image_uri = EntryURI(img_src.removeprefix(config.site_url).removeprefix("/"))

        if not is_video(config.content_path / image_uri):
            super()._upgrade_img(img, parents)
            return

        parent = parents[0]
        grandparent = parents[1]

        def has_single_child(element):
            return len(element) == 1 and not element.text

        img_attrs = img.attrib
        a_attrs = None
        maker = make_figure_video_element

        element_to_swap = img
        containing_element = parent

        if parent.tag == "a" and has_single_child(parent) and grandparent.tag in self.allowed_parents:
            a_attrs = parent.attrib
            element_to_swap = parent
            containing_element = grandparent
            if grandparent.tag == "p" and has_single_child(grandparent):
                element_to_swap = grandparent
                containing_element = parents[2]
        elif parent.tag == "p" and has_single_child(parent):
            element_to_swap = parent
            containing_element = grandparent
        elif parent.tag not in self.allowed_parents:
            maker = make_video_element

        element = maker(self.md.context, image_uri, img_attrs, a_attrs)
        self._swap_element(containing_element, element_to_swap, element)


class ResponsiveImagesAndVideosExtension(ResponsiveImagesExtension):
    def extendMarkdown(self, md):
        md.registerExtension(self)
        self.md = md
        self.reset()
        md.treeprocessors.register(ResponsiveImageAndVideoProcessor(md), "figure", 0)


class MarkdownProcessor(BaseMarkdownProcessor):
    """
    Replaces the default `responsive_images` markdown extension with a video-aware variant.
    """

    def __init__(self):
        extensions = [
            ResponsiveImagesAndVideosExtension() if name == "responsive_images" else name
            for name in config.markdown_extensions.keys()
        ]
        extension_configs = {
            name: cfg for name, cfg in config.markdown_extensions.items() if name != "responsive_images"
        }

        self.markdown = Markdown(
            output_format="html",
            extensions=extensions,
            extension_configs=extension_configs,
        )
