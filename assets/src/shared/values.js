/**
 * Checks for values given in advance (page address, block), the same as the Validator on
 * the server as far as they matter before anything is typed. No dependencies.
 */
import { cleanAnswer } from './conditions';

const CHECKS = {
	date: ( value ) => {
		const part = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec( value );
		if ( ! part ) {
			return false;
		}
		const date = new Date(
			Date.UTC( +part[ 1 ], part[ 2 ] - 1, +part[ 3 ] )
		);
		return (
			date.getUTCDate() === +part[ 3 ] &&
			date.getUTCMonth() === part[ 2 ] - 1
		);
	},
	time: ( value ) => /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test( value ),
	number: ( value ) => /^-?[0-9]+([.,][0-9]+)?$/.test( value ),
	email: ( value ) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test( value ),
	url: ( value ) => /^https?:\/\/[^\s/?#]+[^\s]*$/i.test( value ),
	tel: ( value ) =>
		/^\+?[0-9()/\s.-]{3,40}$/.test( value ) &&
		value.replace( /[^0-9]/g, '' ).length >= 3,
};

/**
 * A value given in advance, cleaned like on the server; null when the field would reject it.
 *
 * @param {string}   type    Field type.
 * @param {string}   raw     Value.
 * @param {string[]} options Options of a choice field.
 * @return {string|null} Clean value, or null.
 */
export function prefillValue( type, raw, options = [] ) {
	const value =
		type === 'textarea'
			? String( raw ).trim()
			: cleanAnswer(
					type,
					String( raw )
						// eslint-disable-next-line no-control-regex
						.replace( /[\u0000-\u001F\u007F]+/g, ' ' )
						.trim()
			  );
	if ( value === '' ) {
		return null;
	}
	if ( [ 'select', 'radio' ].includes( type ) ) {
		return options.includes( value ) ? value : null;
	}
	return ! CHECKS[ type ] || CHECKS[ type ]( value ) ? value : null;
}
