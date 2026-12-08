<?php
/**
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Tests\Unit\Admin;

use Formwerk\Admin\Access;
use Formwerk\Plugin;
use Formwerk\Tests\WpState;
use PHPUnit\Framework\TestCase;

final class AccessTest extends TestCase {

	private const CONFIG = array(
		'forms'       => array( 'editor' ),
		'submissions' => array( 'editor', 'author' ),
	);

	protected function setUp(): void {
		WpState::reset();
	}

	public function test_administrators_always_get_both_rights(): void {
		$this->assertTrue( Access::grants( Plugin::FORMS_CAP, array(), true, Access::EMPTY ) );
		$this->assertTrue( Access::grants( Plugin::SUBMISSIONS_CAP, array(), true, Access::EMPTY ) );
	}

	public function test_chosen_role_gets_the_right(): void {
		$this->assertTrue( Access::grants( Plugin::FORMS_CAP, array( 'editor' ), false, self::CONFIG ) );
		$this->assertTrue( Access::grants( Plugin::SUBMISSIONS_CAP, array( 'author' ), false, self::CONFIG ) );
	}

	public function test_other_role_gets_nothing(): void {
		$this->assertFalse( Access::grants( Plugin::FORMS_CAP, array( 'author' ), false, self::CONFIG ) );
		$this->assertFalse( Access::grants( Plugin::SUBMISSIONS_CAP, array( 'contributor' ), false, self::CONFIG ) );
		$this->assertFalse( Access::grants( Plugin::FORMS_CAP, array(), false, self::CONFIG ) );
	}

	public function test_nobody_but_administrators_by_default(): void {
		$this->assertFalse( Access::grants( Plugin::FORMS_CAP, array( 'editor' ), false, Access::config() ) );
		$this->assertFalse( Access::grants( Plugin::SUBMISSIONS_CAP, array( 'editor' ), false, Access::config() ) );
	}

	public function test_other_capabilities_are_never_granted(): void {
		$this->assertFalse( Access::grants( 'manage_options', array( 'editor' ), false, self::CONFIG ) );
		$this->assertFalse( Access::grants( 'manage_options', array(), true, self::CONFIG ) );
	}

	public function test_sanitize_keeps_only_eligible_roles(): void {
		$clean = Access::sanitize(
			array(
				'forms'       => array( 'editor', 'subscriber', 'ghost', 'editor', 42, array( 'x' ) ),
				'submissions' => 'editor',
				'other'       => array( 'editor' ),
			),
			array( 'administrator', 'editor', 'author' )
		);

		$this->assertSame(
			array(
				'forms'       => array( 'editor' ),
				'submissions' => array(),
			),
			$clean
		);
	}

	public function test_config_repairs_a_broken_option(): void {
		update_option( Access::OPTION, 'nonsense' );
		$this->assertSame( Access::EMPTY, Access::config() );

		update_option(
			Access::OPTION,
			array(
				'forms'       => array( 'editor', 3 ),
				'submissions' => null,
			)
		);
		$this->assertSame(
			array(
				'forms'       => array( 'editor' ),
				'submissions' => array(),
			),
			Access::config()
		);
	}

	public function test_filter_grants_by_role_and_leaves_other_caps_alone(): void {
		update_option( Access::OPTION, self::CONFIG );
		$user  = (object) array( 'roles' => array( 'editor' ) );
		$caps  = array( 'edit_posts' => true );
		$after = $this->access()->filter( $caps, array( Plugin::FORMS_CAP ), array( Plugin::FORMS_CAP ), $user );

		$this->assertTrue( $after[ Plugin::FORMS_CAP ] );
		$this->assertArrayNotHasKey( Plugin::SUBMISSIONS_CAP, $after );
		$this->assertTrue( $after['edit_posts'] );
	}

	public function test_filter_grants_administrators_without_a_role_setting(): void {
		$user  = (object) array( 'roles' => array( 'administrator' ) );
		$after = $this->access()->filter( array( 'manage_options' => true ), array( Plugin::SUBMISSIONS_CAP ), array(), $user );

		$this->assertTrue( $after[ Plugin::SUBMISSIONS_CAP ] );
	}

	public function test_filter_respects_network_administrator_rule_on_multisite(): void {
		WpState::$multisite = true;
		$user               = (object) array( 'roles' => array( 'administrator' ) );
		$after              = $this->access()->filter( array( 'manage_options' => true ), array( Plugin::FORMS_CAP ), array(), $user );

		$this->assertArrayNotHasKey( Plugin::FORMS_CAP, $after );
	}

	private function access( array $eligible = array( 'administrator', 'editor', 'author' ) ): Access {
		return new Access( static fn(): array => $eligible );
	}

	public function test_filter_ignores_a_stored_role_that_is_no_longer_eligible(): void {
		update_option( Access::OPTION, self::CONFIG );
		$user  = (object) array( 'roles' => array( 'author' ) );
		$after = $this->access( array( 'editor' ) )->filter( array(), array( Plugin::SUBMISSIONS_CAP ), array(), $user );

		$this->assertArrayNotHasKey( Plugin::SUBMISSIONS_CAP, $after );
	}

	public function test_parse_recipients_splits_and_checks_entries(): void {
		$this->assertSame(
			array(
				'entries' => array( 'office@example.com', '@example.org' ),
				'invalid' => array( 'nonsense', '@nodot' ),
			),
			Access::parse_recipients( "Office@Example.com, @example.org\nnonsense @nodot office@example.com" )
		);
	}

	public function test_recipients_allowed_by_address_domain_or_admin_email(): void {
		$allowed = array( 'office@example.com', '@team.example.org' );

		$this->assertTrue( Access::recipients_allowed( 'Office@example.com', $allowed, 'admin@site.test' ) );
		$this->assertTrue( Access::recipients_allowed( 'a@team.example.org, office@example.com', $allowed, 'admin@site.test' ) );
		$this->assertTrue( Access::recipients_allowed( 'admin@site.test', array(), 'Admin@Site.test' ) );
		$this->assertFalse( Access::recipients_allowed( 'office@example.com, me@evil.test', $allowed, 'admin@site.test' ) );
		$this->assertFalse( Access::recipients_allowed( 'a@sub.team.example.org', $allowed, 'admin@site.test' ) );
		$this->assertFalse( Access::recipients_allowed( 'someone@example.com', $allowed, 'admin@site.test' ) );
	}

	public function test_a_list_the_form_had_may_stay_unchanged(): void {
		$allowed   = array( 'office@example.com' );
		$unchanged = array( 'Old@Elsewhere.test, office@example.com', 'a@x.de, b@y.de' );

		$this->assertTrue( Access::recipients_allowed( 'office@example.com,old@elsewhere.test', $allowed, 'admin@site.test', $unchanged ) );
		$this->assertTrue( Access::recipients_allowed( 'B@y.de, a@x.de', $allowed, 'admin@site.test', $unchanged ) );
		// Taking an address out of its list, or adding one, needs the allowed list again.
		$this->assertFalse( Access::recipients_allowed( 'old@elsewhere.test', $allowed, 'admin@site.test', $unchanged ) );
		$this->assertFalse( Access::recipients_allowed( 'b@y.de', $allowed, 'admin@site.test', $unchanged ) );
		$this->assertTrue( Access::recipients_allowed( 'office@example.com', $allowed, 'admin@site.test', $unchanged ) );
	}

	public function test_something_that_is_not_one_address_is_never_allowed(): void {
		$allowed = array( '@team.example.org' );

		// The last "@" names an allowed domain, but the mail would go elsewhere.
		$this->assertFalse( Access::recipients_allowed( 'me@evil.test@team.example.org', $allowed, 'admin@site.test' ) );
		$this->assertTrue( Access::recipients_allowed( 'me@team.example.org', $allowed, 'admin@site.test' ) );
	}

	public function test_same_recipients_ignores_order_case_and_spaces(): void {
		$this->assertTrue( Access::same_recipients( 'a@x.de, B@y.de', 'b@y.de,a@x.de' ) );
		$this->assertFalse( Access::same_recipients( 'a@x.de', 'a@x.de, c@z.de' ) );
	}
}
