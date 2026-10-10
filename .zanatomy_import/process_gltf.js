import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { quantize, join } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

async function processFile(inputFile, outputFile) {
    await MeshoptEncoder.ready;
    await MeshoptDecoder.ready;
    
    const io = new NodeIO()
        .registerExtensions(ALL_EXTENSIONS)
        .registerDependencies({
            'meshopt.encoder': MeshoptEncoder,
            'meshopt.decoder': MeshoptDecoder
        });

    const doc = await io.read(inputFile);
    const root = doc.getRoot();

    // The "One Material" Rule:
    // Strip all existing materials and create one single unlit vertex color material
    const materials = root.listMaterials();
    for (const mat of materials) {
        mat.dispose();
    }
    
    // Create new single material
    const singleMaterial = doc.createMaterial('VertexColorMaterial')
        .setBaseColorFactor([1, 1, 1, 1]); // Force pure white base color so vertex colors aren't darkened
    
    // Ensure the material doesn't use PBR specular/roughness that messes with vertex colors in some renderers
    singleMaterial.setRoughnessFactor(1.0);
    singleMaterial.setMetallicFactor(0.0);

    // Apply this material to every primitive
    for (const mesh of root.listMeshes()) {
        for (const prim of mesh.listPrimitives()) {
            prim.setMaterial(singleMaterial);
        }
    }

    // Apply quantization to truncate precision (drastically reduces size)
    await doc.transform(
        quantize()
    );

    // Apply EXT_meshopt_compression extension to the document
    doc.createExtension(ALL_EXTENSIONS.find(ext => ext.EXTENSION_NAME === 'EXT_meshopt_compression'))
        .setRequired(true);

    // Write output
    await io.write(outputFile, doc);
}

const args = process.argv.slice(2);
if (args.length < 2) {
    console.error("Usage: node process_gltf.js <input.glb> <output.glb>");
    process.exit(1);
}

processFile(args[0], args[1]).catch(err => {
    console.error(err);
    process.exit(1);
});
