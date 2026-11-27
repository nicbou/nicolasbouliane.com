from pathlib import Path
from ursus.config import config
from ursus.linters import Linter, LinterResult
from ursus.linters.markdown import MarkdownLinksLinter
from ursus.utils import get_files_in_path
from extensions.utils import is_video
import logging


class UnusedVideosLinter(Linter):
    """
    Flags video files in the content directory that are not linked from any markdown file.
    """

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.all_entry_links = set()

        link_regex = MarkdownLinksLinter.regex

        for markdown_path in get_files_in_path(config.content_path, suffix=".md"):
            with (config.content_path / markdown_path).open() as file:
                for line in file.readlines():
                    for match in link_regex.finditer(line):
                        entry_uri = match["url"].removeprefix("/")
                        self.all_entry_links.add(entry_uri)

    def lint(self, file_path: Path) -> LinterResult:
        if (
            is_video(config.content_path / file_path)
            and str(file_path) not in self.all_entry_links
        ):
            yield None, "Unused video", logging.WARNING
