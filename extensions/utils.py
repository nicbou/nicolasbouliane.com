from pathlib import Path
from ursus.config import config
from ursus.context_processors import Context, EntryURI
from xml.etree import ElementTree
import mimetypes


def is_video(path: Path) -> bool:
    assert path.is_absolute(), "is_video must be called with an absolute path"
    if not path.is_file():
        return False
    mimetype, _ = mimetypes.guess_type(path.name)
    return mimetype is not None and mimetype.startswith("video/")


def make_video_element(
    context: Context, entry_uri: EntryURI, img_attrs={}, a_attrs=None, sizes=None
) -> ElementTree.Element:
    return ElementTree.Element("video", attrib={"src": f"{config.site_url}/{entry_uri}", "controls": ""})


def make_figure_video_element(
    context: Context, entry_uri: EntryURI, img_attrs={}, a_attrs=None, sizes=None
):
    video = make_video_element(context, entry_uri)
    if a_attrs and a_attrs.get("href"):
        a_attrs["target"] = "_blank"
        wrapped = ElementTree.Element("a", a_attrs)
        wrapped.append(video)
    else:
        wrapped = video

    if not img_attrs.get("title"):
        return wrapped

    figure = ElementTree.Element("figure")
    figure.append(wrapped)

    figcaption = ElementTree.SubElement(figure, "figcaption")
    figcaption.text = img_attrs["title"]

    return figure
