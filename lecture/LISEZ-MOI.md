# Lecture des étiquettes (scanner de l'écran Rechercher)

Fichiers utilisés dans le téléphone pour lire le nom écrit sur une étiquette. Aucune photo n'est envoyée.

- `reperer.onnx`, `lire.onnx`, `dico.json` : modèles PaddleOCR PP-OCRv5 mobile (repérage du texte, lecture latine), licence Apache 2.0, https://github.com/PaddlePaddle/PaddleOCR
- `ort*` : ONNX Runtime Web 1.31.1, licence MIT, https://github.com/microsoft/onnxruntime

Si un de ces fichiers change, changer le nom du cache `LECTURE` dans `sw.js`.
