<?php
/**
 * Copy forms within a site and move them between sites.
 *
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Forms;

use Formwerk\Plugin;

/**
 * Turns a form into a portable file and back. Checking the content is left to FormRepository::save(),
 * so an imported form passes exactly the rules of the builder.
 */
final class Transfer {

	/**
	 * Version of the file format. Raise it only when older plugins could not read a new file.
	 */
	public const FORMAT = 1;

	/**
	 * Largest file accepted for import, in bytes.
	 */
	public const MAX_BYTES = 1048576;

	/**
	 * Parts of a form that travel; ID, dates and the spam count belong to the site.
	 */
	private const PARTS = array( 'title', 'fields', 'steps', 'mail', 'confirm', 'messages', 'settings' );

	/**
	 * Form as a portable file.
	 *
	 * @param array<string, mixed> $form Form as returned by FormRepository::find().
	 *
	 * @return array{formwerk: int, version: string, form: array<string, mixed>}
	 */
	public static function export( array $form ): array {
		$out = array();
		foreach ( self::PARTS as $part ) {
			$out[ $part ] = $form[ $part ] ?? array();
		}
		// Default texts stay empty, so they follow the language of the receiving site.
		if ( is_array( $out['messages'] ) ) {
			foreach ( $out['messages'] as $key => $text ) {
				if ( is_string( $text ) && FormRepository::is_default_message( (string) $key, $text ) ) {
					$out['messages'][ $key ] = '';
				}
			}
		}

		return array(
			'formwerk' => self::FORMAT,
			'version'  => Plugin::VERSION,
			'form'     => $out,
		);
	}

	/**
	 * Takes the form out of a file.
	 *
	 * @param mixed $data Decoded JSON.
	 *
	 * @return array{form: array<string, mixed>|null, error: string} Error code '' when the file is usable:
	 *         'not_formwerk', 'format_newer' or 'form_missing' otherwise.
	 */
	public static function unwrap( $data ): array {
		if ( ! is_array( $data ) || ! isset( $data['formwerk'] ) || ! is_int( $data['formwerk'] ) || $data['formwerk'] < 1 ) {
			return self::failure( 'not_formwerk' );
		}
		if ( $data['formwerk'] > self::FORMAT ) {
			return self::failure( 'format_newer' );
		}
		if ( ! isset( $data['form'] ) || ! is_array( $data['form'] ) ) {
			return self::failure( 'form_missing' );
		}

		return array(
			'form'  => array_intersect_key( $data['form'], array_flip( self::PARTS ) ),
			'error' => '',
		);
	}

	/**
	 * Name of a copy that no other form has, within the length a title may have.
	 *
	 * Copying a copy starts again from the original name, so names do not grow "(copy) (copy)".
	 *
	 * @param string   $title Title of the original.
	 * @param string[] $taken Titles of the existing forms.
	 */
	public static function copy_title( string $title, array $taken = array() ): string {
		/* translators: %s: name of the copied form. */
		$first = __( '%s (copy)', 'formwerk' );
		/* translators: 1: name of the copied form, 2: number of the copy. */
		$next = __( '%1$s (copy %2$d)', 'formwerk' );

		// The original name: without a " (copy)" or " (copy 3)" that a previous copy added.
		$suffix = '/' . preg_quote( sprintf( $first, '' ), '/' ) . '$|' . str_replace( '999999', '\\d+', preg_quote( sprintf( $next, '', 999999 ), '/' ) ) . '$/u';
		$base   = (string) preg_replace( $suffix, '', $title );
		$base   = '' === $base ? $title : $base;

		for ( $number = 1; ; $number++ ) {
			$pattern   = 1 === $number ? $first : $next;
			$room      = 200 - mb_strlen( sprintf( $pattern, '', $number ) );
			$candidate = sprintf( $pattern, mb_substr( $base, 0, max( 0, $room ) ), $number );
			if ( ! in_array( $candidate, $taken, true ) ) {
				return $candidate;
			}
		}
	}

	/**
	 * Result for an unusable file.
	 *
	 * @param string $code Error code.
	 *
	 * @return array{form: null, error: string}
	 */
	private static function failure( string $code ): array {
		return array(
			'form'  => null,
			'error' => $code,
		);
	}
}
