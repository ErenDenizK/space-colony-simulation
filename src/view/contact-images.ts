/** The images of all things that touch the ground in a town, one behind the other. */

import {
  DataArrayTexture,
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
  type WebGLRenderer,
} from 'three';
import { CONTACT_LAYERS, CONTACT_SIZE, type Contact } from './objects/outline.ts';

/** Values of one image. */
const LENGTH = CONTACT_LAYERS * CONTACT_SIZE * CONTACT_SIZE * 4;
/** So many images go to the graphics card in one picture. Together, they have 2 MB. */
const IN_ONE_PICTURE = 8;

export class ContactImages {
  texture = roomFor(0);
  /** The place of each image. Those that a town needs no longer stay until another one needs theirs. */
  private readonly rows = new Map<Contact, number>();
  /** Places whose image the graphics card has yet to get. */
  private readonly unsent = new Set<number>();

  /**
   * Returns the number of the first layer of each contact. `room` says how many different ones the
   * town will ever have, because a texture that has to grow is sent as a whole.
   */
  numbers(contacts: readonly Contact[], room = 0): number[] {
    const used = new Set(contacts);
    let places = this.texture.image.depth / CONTACT_LAYERS;
    if (used.size > places) {
      places = Math.max(room, used.size, Math.ceil(1.5 * places));
      this.texture.dispose();
      this.texture = roomFor(places);
      this.rows.clear();
      this.unsent.clear();
    }
    const taken = new Set(this.rows.values());
    const free = Array.from({ length: places }, (_, row) => row).filter((row) => !taken.has(row));
    const idle = [...this.rows.keys()].filter((contact) => !used.has(contact));
    for (const contact of used) {
      if (this.rows.has(contact)) continue;
      let row = free.shift();
      if (row === undefined) {
        // There are at least as many places as contacts in use, so one of the others has one.
        const left = idle.shift()!;
        row = this.rows.get(left)!;
        this.rows.delete(left);
      }
      this.rows.set(contact, row);
      (this.texture.image.data as Uint16Array).set(contact.image, row * LENGTH);
      this.unsent.add(row);
    }
    return contacts.map((contact) => CONTACT_LAYERS * this.rows.get(contact)!);
  }

  /** Sends images that are new, some of them or `all`. Returns whether the graphics card has all. */
  send(renderer: Pick<WebGLRenderer, 'initTexture'>, all: boolean): boolean {
    if (this.unsent.size === 0) return true;
    for (const row of [...this.unsent].slice(0, all ? undefined : IN_ONE_PICTURE)) {
      this.unsent.delete(row);
      for (let layer = 0; layer < CONTACT_LAYERS; layer += 1)
        this.texture.addLayerUpdate(CONTACT_LAYERS * row + layer);
    }
    this.texture.needsUpdate = true;
    renderer.initTexture(this.texture);
    return this.unsent.size === 0;
  }
}

function roomFor(places: number): DataArrayTexture {
  const depth = Math.max(CONTACT_LAYERS * places, 1);
  const data = new Uint16Array(depth * CONTACT_SIZE * CONTACT_SIZE * 4);
  const texture = new DataArrayTexture(data, CONTACT_SIZE, CONTACT_SIZE, depth);
  texture.format = RGBAFormat;
  texture.type = HalfFloatType;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.name = 'contacts';
  return texture;
}
