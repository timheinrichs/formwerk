<?php
/**
 * Which roles besides administrators may work with forms and submissions.
 *
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Admin;

use Formwerk\Plugin;

/**
 * Grants the plugin's own capabilities at runtime, so the roles in the database stay untouched.
 *
 * Mail settings are not part of this: they stay with Plugin::capability().
 */
final class Access {

	public const OPTION = 'formwerk_access';

	/**
	 * Addresses and domains ("@example.com") that people without Plugin::capability() may send notifications to.
	 */
	public const RECIPIENTS_OPTION = 'formwerk_allowed_recipients';

	/**
	 * Setting key per capability.
	 */
	public const AREAS = array(
		Plugin::FORMS_CAP       => 'forms',
		Plugin::SUBMISSIONS_CAP => 'submissions',
	);

	/**
	 * Default: only administrators.
	 */
	public const EMPTY = array(
		'forms'       => array(),
		'submissions' => array(),
	);

	/**
	 * Returns the role slugs that may be chosen; replaceable in tests.
	 *
	 * @var callable(): string[]
	 */
	private $eligible;

	/**
	 * Eligible roles of this request.
	 *
	 * @var string[]|null
	 */
	private ?array $eligible_cache = null;

	/**
	 * Constructor.
	 *
	 * @param callable(): string[]|null $eligible Role slugs that may be chosen. Default: Access::eligible_roles().
	 */
	public function __construct( ?callable $eligible = null ) {
		$this->eligible = $eligible ?? static fn(): array => array_keys( self::eligible_roles() );
	}

	/**
	 * Hooks the capability filter.
	 */
	public function register(): void {
		add_filter( 'user_has_cap', array( $this, 'filter' ), 10, 4 );
	}

	/**
	 * Adds the plugin's capabilities to a user's capabilities when asked for.
	 *
	 * @param array<string, bool> $allcaps Capabilities of the user.
	 * @param string[]            $caps    Primitive capabilities being checked.
	 * @param array<int, mixed>   $args    Original arguments of the check.
	 * @param object              $user    The user (WP_User).
	 * @return array<string, bool>
	 */
	public function filter( $allcaps, $caps, $args, $user ): array {
		$allcaps = is_array( $allcaps ) ? $allcaps : array();
		$asked   = is_array( $caps ) ? array_intersect( array_keys( self::AREAS ), $caps ) : array();
		if ( array() === $asked ) {
			return $allcaps;
		}

		$is_admin = ! empty( $allcaps[ Plugin::capability() ] );
		$roles    = isset( $user->roles ) && is_array( $user->roles ) ? $user->roles : array();
		// A role that lost the right to write posts loses access too, even before the page is saved again.
		$roles  = $is_admin ? $roles : array_intersect( $roles, $this->eligible() );
		$config = self::config();
		foreach ( $asked as $cap ) {
			if ( self::grants( $cap, $roles, $is_admin, $config ) ) {
				$allcaps[ $cap ] = true;
			}
		}

		return $allcaps;
	}

	/**
	 * Role slugs that may be chosen, looked up once per request.
	 *
	 * @return string[]
	 */
	private function eligible(): array {
		if ( null === $this->eligible_cache ) {
			$this->eligible_cache = ( $this->eligible )();
		}

		return $this->eligible_cache;
	}

	/**
	 * Whether a user with these roles gets the capability.
	 *
	 * @param string                  $cap      Capability.
	 * @param string[]                $roles    Role slugs of the user.
	 * @param bool                    $is_admin Whether the user has Plugin::capability().
	 * @param array<string, string[]> $config   Setting as returned by config().
	 */
	public static function grants( string $cap, array $roles, bool $is_admin, array $config ): bool {
		if ( ! isset( self::AREAS[ $cap ] ) ) {
			return false;
		}
		if ( $is_admin ) {
			return true;
		}

		return array() !== array_intersect( $roles, $config[ self::AREAS[ $cap ] ] ?? array() );
	}

	/**
	 * The stored setting, repaired if it was changed by hand.
	 *
	 * @return array<string, string[]>
	 */
	public static function config(): array {
		$raw    = get_option( self::OPTION, array() );
		$config = self::EMPTY;
		if ( ! is_array( $raw ) ) {
			return $config;
		}
		foreach ( array_keys( $config ) as $area ) {
			$config[ $area ] = isset( $raw[ $area ] ) && is_array( $raw[ $area ] )
				? array_values( array_filter( $raw[ $area ], 'is_string' ) )
				: array();
		}

		return $config;
	}

	/**
	 * Keeps only known areas and roles that may be chosen.
	 *
	 * @param mixed    $raw      Submitted setting.
	 * @param string[] $eligible Role slugs that may be chosen.
	 * @return array<string, string[]>
	 */
	public static function sanitize( $raw, array $eligible ): array {
		$clean = self::EMPTY;
		if ( ! is_array( $raw ) ) {
			return $clean;
		}
		foreach ( array_keys( $clean ) as $area ) {
			$roles = isset( $raw[ $area ] ) && is_array( $raw[ $area ] ) ? $raw[ $area ] : array();
			$roles = array_filter( $roles, static fn( $role ): bool => is_string( $role ) && in_array( $role, $eligible, true ) );

			$clean[ $area ] = array_values( array_unique( $roles ) );
		}

		return $clean;
	}

	/**
	 * Roles that may be chosen: those that can write posts. Subscribers and customers never see
	 * submissions, which hold personal data.
	 *
	 * @return array<string, string> Role slug => translated name.
	 */
	public static function eligible_roles(): array {
		$roles = array();
		foreach ( wp_roles()->roles as $slug => $role ) {
			if ( ! empty( $role['capabilities']['edit_posts'] ) ) {
				$roles[ (string) $slug ] = translate_user_role( (string) $role['name'] );
			}
		}

		return $roles;
	}

	/**
	 * Saves a submitted setting.
	 *
	 * @param mixed $raw Submitted setting.
	 */
	public static function save( $raw ): void {
		update_option( self::OPTION, self::sanitize( $raw, array_keys( self::eligible_roles() ) ), false );
	}

	/**
	 * Stored addresses and domains that people without Plugin::capability() may send notifications to.
	 *
	 * @return string[]
	 */
	public static function recipients(): array {
		$raw = get_option( self::RECIPIENTS_OPTION, array() );

		return is_array( $raw ) ? array_values( array_filter( $raw, 'is_string' ) ) : array();
	}

	/**
	 * Splits a list typed by an administrator into addresses and domains.
	 *
	 * @param string $raw One entry per line, or separated by commas or spaces.
	 *
	 * @return array{entries: string[], invalid: string[]}
	 */
	public static function parse_recipients( string $raw ): array {
		$entries = array();
		$invalid = array();
		$parts   = preg_split( '/[\s,;]+/', strtolower( $raw ) );
		foreach ( false === $parts ? array() : $parts as $entry ) {
			if ( '' === $entry ) {
				continue;
			}
			$valid = str_starts_with( $entry, '@' )
				? 1 === preg_match( '/^@([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/', $entry )
				: false !== filter_var( $entry, FILTER_VALIDATE_EMAIL );
			if ( $valid ) {
				$entries[] = $entry;
			} else {
				$invalid[] = $entry;
			}
		}

		return array(
			'entries' => array_values( array_unique( $entries ) ),
			'invalid' => array_values( array_unique( $invalid ) ),
		);
	}

	/**
	 * Whether a recipient list may be saved: it is one of the lists the form already had, unchanged
	 * apart from order and case, or every address in it is allowed (on the list an administrator
	 * allowed, in an allowed domain, or the administration address).
	 *
	 * Something that is not a single complete address is never allowed, so the domain checked
	 * here is the one the mail goes to.
	 *
	 * @param string   $to          Comma-separated addresses, cleaned as they will be saved.
	 * @param string[] $allowed     Addresses and "@domain" entries.
	 * @param string   $admin_email The site's administration address, always allowed.
	 * @param string[] $unchanged   Comma-separated lists the form had before; each may stay as it is.
	 */
	public static function recipients_allowed( string $to, array $allowed, string $admin_email, array $unchanged = array() ): bool {
		foreach ( $unchanged as $list ) {
			if ( self::same_recipients( $to, (string) $list ) ) {
				return true;
			}
		}
		$allowed[] = strtolower( trim( $admin_email ) );
		foreach ( self::addresses( $to ) as $address ) {
			if ( false === filter_var( $address, FILTER_VALIDATE_EMAIL ) ) {
				return false;
			}
			$domain = substr( (string) strrchr( $address, '@' ), 0 );
			if ( ! in_array( $address, $allowed, true ) && ( '' === $domain || ! in_array( $domain, $allowed, true ) ) ) {
				return false;
			}
		}

		return true;
	}

	/**
	 * Whether two recipient lists name the same addresses, in any order and case.
	 *
	 * @param string $a Comma-separated addresses.
	 * @param string $b Comma-separated addresses.
	 */
	public static function same_recipients( string $a, string $b ): bool {
		return self::addresses( $a ) === self::addresses( $b );
	}

	/**
	 * Normalised, sorted addresses of a list.
	 *
	 * @param string $to Comma-separated addresses.
	 *
	 * @return string[]
	 */
	private static function addresses( string $to ): array {
		$list = array_filter( array_map( static fn( string $item ): string => strtolower( trim( $item ) ), explode( ',', $to ) ) );
		$list = array_values( array_unique( $list ) );
		sort( $list );

		return $list;
	}
}
