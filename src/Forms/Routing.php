<?php
/**
 * Recipients of the notification that depend on the answers.
 *
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Forms;

/**
 * A form can send its notification to other addresses depending on the answers: "when ‘Topic’ is
 * ‘Invoice’, send to accounts@example.com". Every route whose condition applies receives the
 * email; the addresses under "Send to" receive it only when no route applies.
 *
 * Addresses are always fixed: nothing a visitor types decides where the notification goes.
 *
 * Pure logic: no WordPress functions. Checking an address is passed in as a callable.
 */
final class Routing {

	public const MAX_ROUTES = 20;

	/**
	 * Cleans the routes as sent by the builder or stored. Only the first MAX_ROUTES are kept;
	 * too_many() tells whether more were sent. An entry that is not a route stays as an empty
	 * one, so errors keep pointing at the position the builder shows.
	 *
	 * @param mixed $raw Routes.
	 *
	 * @return array<int, array{to: string, conditions: array<string, mixed>}>
	 */
	public static function clean( $raw ): array {
		$routes = array();
		foreach ( is_array( $raw ) ? array_slice( array_values( $raw ), 0, self::MAX_ROUTES ) : array() as $route ) {
			$route    = is_array( $route ) ? $route : array();
			$routes[] = array(
				'to'         => self::line( is_string( $route['to'] ?? null ) ? $route['to'] : '' ),
				'conditions' => Conditions::clean( $route['conditions'] ?? null ),
			);
		}

		return $routes;
	}

	/**
	 * Whether more routes were sent than a form may have.
	 *
	 * @param mixed $raw Routes.
	 */
	public static function too_many( $raw ): bool {
		return is_array( $raw ) && count( $raw ) > self::MAX_ROUTES;
	}

	/**
	 * A list of addresses as it is saved: control characters become spaces, at most 1000 characters.
	 *
	 * @param string $to Comma-separated addresses.
	 */
	public static function line( string $to ): string {
		return mb_substr( trim( (string) preg_replace( '/[\x00-\x1F\x7F]+/', ' ', $to ) ), 0, 1000 );
	}

	/**
	 * Problems that keep a form from being saved.
	 *
	 * A route may look at every field with an answer, wherever it is in the form, because the
	 * email goes out after the whole form was sent. A route can have one problem with its
	 * addresses and one with its rules; both are reported.
	 *
	 * Codes of rule problems start with "route_" instead of "condition_": the builder words them
	 * for a routing, where the position of a field does not matter.
	 *
	 * @param array<int, array<string, mixed>> $routes   Clean routes.
	 * @param array<int, array<string, mixed>> $fields   Normalised fields.
	 * @param callable                         $is_email Says whether a string is an email address.
	 *
	 * @return array<int, array<string, mixed>> Errors in the shape of FormRepository::save().
	 */
	public static function errors( array $routes, array $fields, callable $is_email ): array {
		$sources = array();
		foreach ( $fields as $field ) {
			if ( Schema::has_value( (string) $field['type'] ) ) {
				$sources[ (string) $field['id'] ] = $field;
			}
		}

		$errors = array();
		foreach ( $routes as $index => $route ) {
			$rules = Conditions::is_set( $route['conditions'] ) ? Conditions::problem( $route['conditions'], $sources ) : 'route_conditions_required';
			$codes = array( self::to_problem( $route['to'], $is_email ), (string) preg_replace( '/^condition_/', 'route_', $rules ) );
			foreach ( array_filter( $codes ) as $code ) {
				$errors[] = array(
					'path'  => 'mail.routes',
					'route' => $index,
					'code'  => $code,
				);
			}
		}

		return $errors;
	}

	/**
	 * Who receives the notification for these answers: the addresses of every route that applies,
	 * each once, or the addresses under "Send to" when none applies.
	 *
	 * @param array<string, mixed>             $mail     Mail settings with 'to' and 'routes'.
	 * @param array<int, array<string, mixed>> $fields   Fields of the form.
	 * @param array<string, mixed>             $values   Answers of the shown fields, by field name.
	 * @param callable                         $is_email Says whether a string is an email address.
	 *
	 * @return string[]
	 */
	public static function recipients( array $mail, array $fields, array $values, callable $is_email ): array {
		$routed = array();
		foreach ( self::clean( $mail['routes'] ?? array() ) as $route ) {
			// A route without rules would apply to everything; saving does not allow it, so it is skipped here too.
			if ( Conditions::is_set( $route['conditions'] ) && Conditions::holds( $route['conditions'], $fields, $values ) ) {
				$routed = array_merge( $routed, self::addresses( $route['to'], $is_email ) );
			}
		}
		$recipients = array() !== $routed ? $routed : self::addresses( (string) ( $mail['to'] ?? '' ), $is_email );

		$unique = array();
		foreach ( $recipients as $address ) {
			$unique[ strtolower( $address ) ] ??= $address;
		}

		return array_values( $unique );
	}

	/**
	 * The valid addresses of a comma-separated list.
	 *
	 * @param string   $to       Comma-separated addresses.
	 * @param callable $is_email Says whether a string is an email address.
	 *
	 * @return string[]
	 */
	public static function addresses( string $to, callable $is_email ): array {
		$addresses = array();
		foreach ( explode( ',', $to ) as $address ) {
			$address = trim( $address );
			if ( '' !== $address && $is_email( $address ) ) {
				$addresses[] = $address;
			}
		}

		return $addresses;
	}

	/**
	 * What is wrong with the addresses of a route, or ''.
	 *
	 * @param string   $to       Comma-separated addresses.
	 * @param callable $is_email Says whether a string is an email address.
	 */
	private static function to_problem( string $to, callable $is_email ): string {
		if ( '' === trim( $to ) ) {
			return 'route_to_required';
		}
		foreach ( explode( ',', $to ) as $address ) {
			if ( ! $is_email( trim( $address ) ) ) {
				return str_contains( $to, '{' ) ? 'route_to_placeholder' : 'route_to_invalid';
			}
		}

		return '';
	}
}
