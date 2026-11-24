import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { quantize, meshopt } from '@gltf-transform/functions';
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

    // Ensure canonicalId is stamped on both glTF node extras and mesh extras
    for (const node of root.listNodes()) {
        const mesh = node.getMesh();
        if (!mesh) continue;
        const nodeExtras = node.getExtras() || {};
        const meshExtras = mesh.getExtras() || {};
        const canonicalId = nodeExtras.canonicalId || meshExtras.canonicalId || node.getName() || mesh.getName();
        if (canonicalId) {
            node.setExtras({ ...nodeExtras, canonicalId });
            mesh.setExtras({ ...meshExtras, canonicalId });
        }
    }

    // Apply quantization to truncate precision and EXT_meshopt_compression to encode geometry
    await doc.transform(
        quantize(),
        meshopt({ encoder: MeshoptEncoder, level: 'medium' })
    );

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
