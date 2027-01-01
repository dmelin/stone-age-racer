import * as T from 'three';

export function makeDizzyMarkers(scene, drivers) {
  const yellow = new T.MeshBasicMaterial({ color: 0xffd05a });
  const cream = new T.MeshBasicMaterial({ color: 0xffedb2 });
  const curve = new T.CatmullRomCurve3(Array.from({ length: 28 }, (_, i) => {
    const t = i / 27;
    const turn = t * Math.PI * 2.45;
    const radius = .43 - .19 * t;
    return new T.Vector3(radius * Math.cos(turn), t * .24, radius * Math.sin(turn));
  }));
  const swirl = new T.TubeGeometry(curve, 36, .033, 6, false);
  const light = new T.OctahedronGeometry(.075);
  function makeMarker(driver) {
    const group = new T.Group();
    group.add(new T.Mesh(swirl, yellow));
    const star = new T.Mesh(light, cream);
    star.position.set(.56, .12, 0);
    group.add(star);
    const spark = new T.Mesh(light, cream);
    spark.scale.setScalar(.68);
    spark.position.set(-.42, .28, .23);
    group.add(spark);
    group.visible = false;
    scene.add(group);
    return { driver, group };
  }
  const markers = drivers.map(makeMarker);

  function updateDizzyMarkers(time) {
    for (const { driver, group } of markers) {
      group.visible = driver.root.visible && driver.dizzy > 0;
      if (!group.visible) continue;
      group.position.copy(driver.root.position);
      group.position.y += 1.53;
      group.rotation.y = time * .009;
      group.rotation.z = .16;
    }
  }
  updateDizzyMarkers.add = driver => markers.push(makeMarker(driver));
  return updateDizzyMarkers;
}
