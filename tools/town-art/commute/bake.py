"""Bake only the registered ecology layer; usage in nature/README.md."""
import sys

import cv2

from nature.beds import tree_beds
from nature.gltf import Asset
from nature.hydrangea import gardens
from nature.meadow import grasses, litter
from nature.planting import arrange, borders
from nature.soil import ground
from nature.transition import transition
from nature.wood import wood


def main(root, destination):
    cv2.setNumThreads(2)
    asset = Asset(root)
    ground(asset)
    groups, verge = arrange()
    meadow = grasses(asset, tree_beds(asset))
    litter(asset)
    bark, foliage = wood(asset)
    petals = gardens(asset, bark, foliage)
    borders(asset, bark, foliage, petals, meadow, groups, verge)
    transition(asset)
    asset.save(destination)


if __name__ == '__main__':
    main(*sys.argv[1:])
