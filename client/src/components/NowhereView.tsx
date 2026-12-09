"use client";

const ADDRESS_SHAPE = /^[a-z0-9]+(-[a-z0-9]+)*\.zz$/;

interface Props {
  address: string;
  onPublishHere: (address: string) => void;
}

/** A page that was asked for and does not exist. Our own UI, not author markup. */
export function NowhereView({ address, onPublishHere }: Props) {
  const looksLikeAddress = ADDRESS_SHAPE.test(address);
  return (
    <div className="nowhere">
      <p className="eyebrow">Nowhere</p>
      <h1 className="nowhere-address">{address}</h1>
      {looksLikeAddress ? (
        <p>Nothing has ever been published at this address. It is a link that leads nowhere, for now.</p>
      ) : (
        <p>
          That is not an address in this web. Addresses look like <code>tidepool.zz</code>, and nothing outside this
          web can be reached from here.
        </p>
      )}
      <div className="nowhere-actions">
        {looksLikeAddress && (
          <button type="button" className="btn" onClick={() => onPublishHere(address)}>
            Publish a page here
          </button>
        )}
      </div>
    </div>
  );
}
