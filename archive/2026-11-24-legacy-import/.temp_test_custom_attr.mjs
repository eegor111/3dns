import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { quantize, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import fs from 'fs';

async function testCustomAttr() {
    await MeshoptEncoder.ready;
    await MeshoptDecoder.ready;
    
    const io = new NodeIO()
        .registerExtensions(ALL_EXTENSIONS)
        .registerDependencies({
            'meshopt.encoder': MeshoptEncoder,
            'meshopt.decoder': MeshoptDecoder
        });

    const doc = await io.read('C:/repos/3dns/.temp/test_multimat.glb');
    const root = doc.getRoot();

    // Check meshes and primitives
    for (const mesh of root.listMeshes()) {
        console.log(`Mesh: ${mesh.getName()}`);
        for (const prim of mesh.listPrimitives()) {
            console.log(`  Primitive: material = ${prim.getMaterial()?.getName()}`);
            const attrs = prim.listSemantics();
            console.log(`  Attributes: ${attrs.join(', ')}`);
        }
    }

    // Now let's try creating a custom attribute '_TISSUE_ID' or '_BATCHID' or 'JOINTS_0'
    const mesh = root.listMeshes()[0];
    const prim = mesh.listPrimitives()[0];
    const pos = prim.getAttribute('POSITION');
    const count = pos.getCount();

    // Create custom attribute _TISSUE_ID
    const tagAccessor = doc.createAccessor('_TISSUE_ID')
        .setType('SCALAR')
        .setArray(new Uint8Array(count).fill(42));
    prim.setAttribute('_TISSUE_ID', tagAccessor);

    console.log(`Added _TISSUE_ID accessor with ${count} items`);

    // Now test quantize and meshopt on it
    try {
        await doc.transform(
            quantize(),
            meshopt({ encoder: MeshoptEncoder, level: 'medium' })
        );
        console.log("Successfully ran quantize + meshopt with _TISSUE_ID!");
    } catch (e) {
        console.error("Error during quantize + meshopt:", e.message);
    }

    const outFile = 'C:/repos/3dns/.temp/test_custom_attr_out.glb';
    await io.write(outFile, doc);
    console.log(`Saved output to ${outFile}`);

    // Read back and verify
    const doc2 = await io.read(outFile);
    for (const m of doc2.getRoot().listMeshes()) {
        for (const p of m.listPrimitives()) {
            console.log(`Read back primitive attributes: ${p.listSemantics().join(', ')}`);
            const a = p.getAttribute('_TISSUE_ID');
            if (a) {
                console.log(`_TISSUE_ID found! count: ${a.getCount()}, val[0]: ${a.getElement(0, [])}`);
            }
        }
    }
}

testCustomAttr().catch(console.error);
