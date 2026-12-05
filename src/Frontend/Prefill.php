<?php
/**
 * Values a form starts with.
 *
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Frontend;

use Formwerk\Forms\Schema;
use Formwerk\Forms\Validator;

/**
 * Works out the values a form is printed with: values given by the shortcode or the block win
 * over the default values of the fields. Values from the address of the page are set in the
 * browser, so cached pages never carry the values of another visitor.
 *
 * Pure logic: no WordPress functions.
 */
final class Prefill {

	/**
	 * Start values by field name. Only fields that can be prefilled are included, and only
	 * values the form would accept.
	 *
	 * @param array<int, array<string, mixed>> $fields Normalised fields.
	 * @param array<string, mixed>             $given  Values from the shortcode or block, by field name.
	 *
	 * @return array<string, string>
	 */
	public static function values( array $fields, array $given ): array {
		$values = array();
		foreach ( $fields as $field ) {
			$type = (string) $field['type'];
			$name = (string) $field['name'];
			if ( '' === $name || ! Schema::can_prefill( $type ) ) {
				continue;
			}
			$value = (string) ( $field['default'] ?? '' );
			if ( isset( $given[ $name ] ) && is_scalar( $given[ $name ] ) ) {
				list( $clean, $error ) = Validator::clean( $field, $given[ $name ] );
				if ( '' === $error && is_string( $clean ) && '' !== $clean ) {
					$value = $clean;
				}
			}
			if ( '' !== $value ) {
				$values[ $name ] = $value;
			}
		}

		return $values;
	}

	/**
	 * Values from shortcode attributes: every named attribute other than the form ID.
	 *
	 * @param array<int|string, mixed> $attributes Shortcode attributes.
	 *
	 * @return array<string, string>
	 */
	public static function from_attributes( array $attributes ): array {
		$values = array();
		foreach ( $attributes as $key => $value ) {
			if ( is_string( $key ) && 'id' !== $key && is_scalar( $value ) ) {
				$values[ $key ] = (string) $value;
			}
		}

		return $values;
	}
}
